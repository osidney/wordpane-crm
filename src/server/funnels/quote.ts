import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getSql } from "@/lib/db";
import type { FunnelAiRule, FunnelQuote } from "@/lib/funnel-ai";
import { proposalInput, type Product } from "@/lib/proposals";
import { todayInBrazil } from "@/server/asaas/types";
import { addDaysISO } from "@/lib/time/slots";
import type { StageTransaction } from "@/server/leads/stage-history";
import { prepareProposalWrite } from "@/server/proposals/service";

type Evidence = { id: string; text: string | null };
export type QuoteEvidence = FunnelQuote & { evidenceId: string };
export type QuotePreparation = Awaited<ReturnType<typeof prepareQuote>>;

function normalized(text: string) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .replace(/(\d)\s+(mb|gb|tb)\b/g, "$1$2").replace(/[^a-z0-9]+/g, " ").trim();
}

export function quoteRequested(body: string) {
  const text = normalized(body);
  if (/\b(?:nao|sem|dispenso|cancele)\b.{0,32}\b(?:orcamento|cotacao|proposta)\b/.test(text)) return false;
  return /\b(?:quanto custa|quanto fica|qual o (?:preco|valor))\b/.test(text) ||
    /\b(?:quero|gostaria|preciso|solicito|manda|mandar|mande|envia|enviar|envie|passa|passar|passe|pode me dar|faz|fazer)\b.{0,42}\b(?:orcamento|cotacao|proposta)\b/.test(text) ||
    /^(?:orcamento|cotacao|proposta)(?: (?:de|do|da|para|por favor)\b|$)/.test(text);
}

export function quotedProduct(text: string, products: Product[]): Product | null {
  const message = " " + normalized(text) + " ";
  const matches = products.filter(product=> {
    const name = normalized(product.name);
    return !!name && message.includes(" " + name + " ");
  });
  return matches.length === 1 ? matches[0]! : null;
}

export async function readQuoteEvidence(org: string, conversation: string): Promise<(Evidence & QuoteEvidence) | null> {
  const pg = getSql();
  const [evidence] = await pg<Evidence[]>`
    select m.id,case when m.type<>'revoked' then coalesce(nullif(m.text,''),a.transcript) end as text
    from message m
    join conversation c on c.id=m.conversation_id and c.organization_id=m.organization_id
    left join audio_note a on a.organization_id=m.organization_id and a.message_id=m.id and a.show_transcript and m.type<>'revoked'
    where m.organization_id=${org} and c.id=${conversation} and m.direction='in'
      and not c.is_test and not c.archived
    order by m.created_at desc,m.id desc limit 1`;
  if (!evidence?.text || !quoteRequested(evidence.text)) return null;
  const products = await pg<Product[]>`
    select id,name,description,unit_cents as "unitCents" from proposal_product
    where organization_id=${org} and archived_at is null
      and exists(select 1 from settings_module where organization_id=${org} and module='proposals')`;
  const product = quotedProduct(evidence.text, products);
  return {...evidence,evidenceId:evidence.id,productId:product?.id ?? null,productName:product?.name ?? null};
}

export async function prepareQuote(org: string, contactId: string, quote: QuoteEvidence | null) {
  if (!quote?.productId) return null;
  const [product] = await getSql()<Product[]>`
    select id,name,description,unit_cents as "unitCents" from proposal_product
    where organization_id=${org} and id=${quote.productId} and archived_at is null
      and exists(select 1 from settings_module where organization_id=${org} and module='proposals')`;
  if (!product || product.name !== quote.productName) return null;
  const day = todayInBrazil();
  const parsed = proposalInput.safeParse({
    title: ("Cotação · " + product.name).slice(0,180),
    contactId,
    billingType: "PIX",
    validUntil: addDaysISO(day,7),
    dueDate: addDaysISO(day,14),
    visibleFields: [],
    items: [{...product, productId: product.id, quantity: 1}],
  });
  return parsed.success ? {product, values:await prepareProposalWrite(org,parsed.data)} : null;
}

export async function usableQuoteEvidence(tx: StageTransaction,input: {
  org:string; conversation:string; evidenceId:string; originalAssignee?:string|null;
}) {
  const [row] = await tx.execute<Evidence>(sql`
    select m.id,case when m.type<>'revoked' then coalesce(nullif(m.text,''),a.transcript) end as text
    from conversation c
    join message m on m.conversation_id=c.id and m.organization_id=c.organization_id and m.id=${input.evidenceId}
    left join audio_note a on a.organization_id=m.organization_id and a.message_id=m.id and a.show_transcript and m.type<>'revoked'
    where c.organization_id=${input.org} and c.id=${input.conversation} and m.direction='in'
      and not c.archived and not c.is_test
      ${input.originalAssignee !== undefined ? sql`and c.assignee_id is not distinct from ${input.originalAssignee}::text
        and m.id=(select id from message newest where newest.organization_id=c.organization_id
        and newest.conversation_id=c.id and newest.direction='in' order by newest.created_at desc,newest.id desc limit 1)` : sql``}
    for share of c,m`);
  return !!row?.text && quoteRequested(row.text);
}

export async function recordQuoteExecution(tx: StageTransaction,input:{
  org:string; lead:string; conversation:string; stage:string; contact:string; rule:FunnelAiRule;
  quote:QuoteEvidence; draft:QuotePreparation; reviewer?:string;
}) {
  const {org,lead,conversation,stage,contact,rule,quote,draft,reviewer} = input;
  if (!rule.quote) return;
  const [execution] = await tx.execute<{id:string}>(sql`
    insert into funnel_quote_execution(organization_id,lead_id,conversation_id,stage_id,evidence_id)
    values(${org},${lead},${conversation},${stage},${quote.evidenceId})
    on conflict (organization_id,conversation_id,stage_id,evidence_id) do nothing returning id`);
  if (!execution) return;

  const [task] = await tx.execute<{id:string}>(sql`
    with assignee as (
      select m.id from conversation c join lead l on l.organization_id=c.organization_id and l.id=${lead}
      join member m on m.organization_id=c.organization_id
      where c.organization_id=${org} and c.id=${conversation}
        and (m.role='owner' or (
          (m.id in (c.assignee_id,l.next_owner) or m.user_id=${reviewer ?? null})
          and (m.crm_policy is null or (m.crm_policy->'modules'->>'tasks' = 'operate'
            and m.crm_policy->'modules'->>'inbox' in ('operate','read')
            and m.crm_policy->'modules'->>'pipeline' in ('operate','read')))
          and crm_can_read_conversation(c,m.id,coalesce(m.crm_policy->>'scope','all'),coalesce((m.crm_policy->>'triage')::boolean,true))
          and crm_can_read_contact(c.organization_id,c.contact_id,m.id,coalesce(m.crm_policy->>'scope','all'),coalesce((m.crm_policy->>'triage')::boolean,true))
        ))
      order by (m.id=c.assignee_id) desc nulls last,(m.id=l.next_owner) desc nulls last,
        (m.user_id=${reviewer ?? null}) desc nulls last,m.id limit 1
    )
    insert into crm_task(organization_id,creator_id,assignee_id,title,description,due_at,
      reminder_minutes,links,request_id,request_hash)
    select ${org},(select id from member where organization_id=${org} and user_id=${reviewer ?? null}),assignee.id,${rule.nextAction || "Revisar pedido de cotação"},
      ${quote.productName ? "Produto identificado no catálogo: " + quote.productName : "Confirme na conversa o produto que o cliente deseja cotar."},
      now()+make_interval(hours => ${rule.quote.dueHours}::int),15,
      ${JSON.stringify([{kind:"lead",id:lead},{kind:"message",id:quote.evidenceId}])}::jsonb,
      ${execution.id},${createHash("sha256").update(execution.id).digest("hex")}
    from assignee
    where exists(select 1 from settings_module where organization_id=${org} and module='tasks')
    returning id`);

  let proposalId: string | null = null;
  const productId = quote.productId;
  if (draft && productId) {
    const [product] = await tx.execute<{id:string}>(sql`
      select id from proposal_product where organization_id=${org} and id=${productId}
        and name=${draft.product.name} and description=${draft.product.description} and unit_cents=${draft.product.unitCents}
        and archived_at is null
        and exists(select 1 from settings_module where organization_id=${org} and module='proposals')
      for share`);
    if (product) {
      const value = draft.values;
      const [proposal] = await tx.execute<{id:string}>(sql`
        insert into crm_proposal(organization_id,contact_id,lead_id,created_by,title,total_cents,billing_type,due_date,valid_until,content,payer_snapshot)
        values(${org},${contact},${lead},${reviewer ?? null},${value.title},${value.total_cents},${value.billing_type},
          ${value.due_date}::date,${value.valid_until}::date,${value.content}::jsonb,${value.payer_snapshot}::jsonb)
        returning id`);
      proposalId = proposal?.id ?? null;
    }
  }

  await tx.execute(sql`
    update funnel_quote_execution set task_id=${task?.id ?? null},proposal_id=${proposalId},
      product_id=(select id from proposal_product where organization_id=${org} and id=${productId})
    where organization_id=${org} and id=${execution.id}`);
  const summary = [
    "Pedido de cotação registrado pela IA.",
    quote.productName ? "Produto identificado: " + quote.productName + "." : "Produto a confirmar com a equipe.",
    task ? "Tarefa comercial criada." : "Tarefa não criada. Confira o módulo Tarefas e o responsável.",
    proposalId ? "Rascunho criado para revisão." : "Rascunho não criado. Confira o módulo Propostas e o produto.",
  ].join(" ");
  await tx.execute(sql`insert into lead_activity(id,lead_id,actor_id,kind,body)
    values(${randomUUID()},${lead},${reviewer ?? null},'note',${summary})`);
  return { taskId: task?.id ?? null, proposalId };
}
