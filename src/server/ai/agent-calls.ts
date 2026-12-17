import { scoped } from "@/lib/db/tenant";
import { desc, eq, isNull } from "drizzle-orm";
import { getDb, schema, getSql } from "@/lib/db";
import {
  encryptSecret,
  decryptSecret,
  type EncryptedValue,
} from "@/lib/crypto";
import {
  parseCall,
  validCallSignature,
  type AgentCall,
} from "@/lib/agent-calls";
import { z } from "zod";

export async function receiveCall(id: string, req: Request) {
  if (!z.uuid().safeParse(id).success) return 404;
  const signature = req.headers.get("elevenlabs-signature");
  if (!signature) return 401;
  const sql = getSql();
  const [connector] = await sql<
    {
      organization_id: string;
      name: string;
      agent_id: string;
      secret: EncryptedValue;
    }[]
  >`select organization_id,name,agent_id,secret from crm_call_connector where id=${id} and enabled`;
  if (!connector) return 404;
  const reader = req.body?.getReader();
  if (!reader) return 400;
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 2 * 1024 * 1024) {
      await reader.cancel();
      return 413;
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  if (!validCallSignature(bytes, signature, decryptSecret(connector.secret)))
    return 401;
  let raw: unknown;
  try {
    raw = JSON.parse(bytes.toString("utf8"));
  } catch {
    return 400;
  }
  const event = z.object({ type: z.string() }).safeParse(raw);
  if (!event.success) return 400;
  if (event.data.type !== "post_call_transcription") return 204;
  const call = parseCall(raw, connector.agent_id);
  if (!call) return 422;
  const org = connector.organization_id;
  const content = encryptSecret(
    JSON.stringify({ ...call, name: connector.name }),
  );
  // Nunca inferir pelo nome, últimos dígitos ou um telefone citado pelo modelo.
  await sql.begin(async (tx) => {
    const [stored] =
      await tx`insert into crm_agent_call(organization_id,remote_id,started_at,content,conversation_id)
select h.organization_id,${call.remoteId},to_timestamp(${call.started}),${JSON.stringify(content)}::text::jsonb,
(select case when count(*)=1 then min(c.id) end from contact p
 join conversation c on c.organization_id=p.organization_id and c.contact_id=p.id and not c.is_test
 where p.organization_id=h.organization_id and p.archived_at is null and p.channel='whatsapp'
 and p.wa_identity not like '%@g.us'
 and regexp_replace(p.phone,'[^0-9]','','g')=${call.number})
from crm_call_connector h where h.id=${id} and h.organization_id=${org} and h.enabled and h.secret=${JSON.stringify(connector.secret)}::text::jsonb
on conflict (organization_id,remote_id) do nothing returning conversation_id`;
    // The insertion above reserves one follow-up per signed call, even on retries.
    if (!stored?.conversation_id || !call.callback) return;
    const [task] = await tx`with responsible as (
    select m.id from conversation c join member m on m.organization_id=c.organization_id
    where c.organization_id=${org} and c.id=${stored.conversation_id} and not c.is_test
    and (m.role='owner' or (m.id=c.assignee_id
      and (m.crm_policy is null or (m.crm_policy->'modules'->>'tasks'='operate' and m.crm_policy->'modules'->>'inbox' in ('operate','read')))
      and crm_can_read_conversation(c,m.id,coalesce(m.crm_policy->>'scope','all'),coalesce((m.crm_policy->>'triage')::boolean,true))))
    order by (m.id=c.assignee_id) desc nulls last,m.id limit 1)
    insert into crm_task(organization_id,creator_id,assignee_id,title,description,due_at,reminder_minutes,links,request_id,request_hash)
    select ${org},null,r.id,${call.callback},'Confira o histórico da ligação e a autorização do contato antes de retornar.',
    now()+interval '30 minutes',10,${JSON.stringify([{ kind: "conversation", id: stored.conversation_id }])}::text::jsonb,gen_random_uuid(),'voice-review'
    from responsible r where exists(select 1 from settings_module where organization_id=${org} and module='tasks') returning id`;
    if (task) {
      const linked = encryptSecret(
        JSON.stringify({ ...call, name: connector.name, taskCreated: true }),
      );
      await tx`update crm_agent_call set content=${JSON.stringify(linked)}::text::jsonb where organization_id=${org} and remote_id=${call.remoteId}`;
    }
  });
  return 200;
}

export async function recentCalls(
  org: string,
  thread: string | null,
  limit = 10,
  offset = 0,
) {
  const c = schema.agentCall;
  const rows = await getDb()
    .select({ content: c.content })
    .from(c)
    .where(
      scoped(
        c.organizationId,
        org,
        thread === null
          ? isNull(c.conversationId)
          : eq(c.conversationId, thread),
      ),
    )
    .orderBy(desc(c.startedAt), c.remoteId)
    .limit(limit)
    .offset(offset);
  return rows.map((row) => JSON.parse(decryptSecret(row.content)) as AgentCall);
}

export async function callPage(
  org: string,
  thread: string | null,
  req: Request,
) {
  const parsed = z.coerce
    .number()
    .int()
    .min(0)
    .max(1000000)
    .safeParse(new URL(req.url).searchParams.get("page") ?? 0);
  if (!parsed.success) return new Response(null, { status: 400 });
  const list = await recentCalls(org, thread, 11, parsed.data * 10);
  return Response.json(
    { items: list.slice(0, 10), more: list.length > 10 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

// Só a referência viaja na URL. Releia os dados após a autorização da conversa.
export async function callTaskDraft(
  org: string,
  thread: string,
  remoteId: string,
) {
  if (!/^[\w-]{1,200}$/.test(remoteId)) return null;
  const c = schema.agentCall;
  const [row] = await getDb()
    .select({ content: c.content })
    .from(c)
    .where(
      scoped(
        c.organizationId,
        org,
        eq(c.conversationId, thread),
        eq(c.remoteId, remoteId),
      ),
    )
    .limit(1);
  if (!row) return null;
  return draftFromCall(JSON.parse(decryptSecret(row.content)) as AgentCall);
}

export function draftFromCall(call: Pick<AgentCall, "next" | "summary">) {
  const next = call.next.trim();
  const summary = call.summary?.trim();
  if (!next && !summary) return null;
  function limit(s: string, n: number) {
    return s.length <= n
      ? s
      : s.slice(0, n - 1).replace(/[\uD800-\uDBFF]$/, "") + "…";
  }
  return {
    title: limit(
      next.replace(/\s+/g, " ") || "Acompanhar ligação com o cliente",
      250,
    ),
    description: limit(
      [
        next && "Próxima ação sugerida pela IA\n" + next,
        summary && "Resumo da ligação gerado por IA\n" + summary,
      ]
        .filter(Boolean)
        .join("\n\n"),
      16000,
    ),
  };
}
