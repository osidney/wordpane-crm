import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { sendText } from "@/server/inbox/send";
import type { UazInteractive } from "@/lib/uazapi-interactive";
import { binding, service } from "./service";
import {
  call,
  guest,
  invoiceLink,
  list,
  row,
  FenceError,
  type Access,
} from "./api";

type Buttons = Extract<UazInteractive, { type: "buttons" }>["buttons"];
const send = (org: string, conv: string, text: string, buttons?: Buttons) =>
  sendText({
    organizationId: org,
    conversationId: conv,
    text,
    uazapiButtons: buttons ? { type: "buttons", text, buttons } : undefined,
  });
const positive = z.coerce.number().int().positive();
const amount = z
  .union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)])
  .transform(Number)
  .pipe(z.number().finite());
const quoteSchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  total: amount,
  items: z
    .array(
      z.object({
        title: z.string().min(1),
        period: z.string().nullish(),
        renewal: amount,
        setup_price: amount,
      }),
    )
    .length(1),
});
type Terms = z.infer<typeof quoteSchema>;
type Item = {
  product_id: number;
  period?: string;
  quantity: number;
  config?: {
    domain: { action: string; owndomain_sld: string; owndomain_tld: string };
  };
};
async function quote(access: Access, client: number, item: Item) {
  return quoteSchema.parse(
    await call(access, "order/quote", { client_id: client, items: [item] }),
  );
}
function formatOffer(terms: Terms, instruction: string, domain?: string) {
  const line = terms.items[0]!,
    money = (n: number) =>
      new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: terms.currency,
      }).format(n);
  const periods: Record<string,string> = {"1M":"mensal","3M":"trimestral","6M":"semestral","1Y":"anual","2Y":"a cada 2 anos","3Y":"a cada 3 anos"};
  return [
    line.title,
    ...(domain ? ["Domínio: " + domain] : []),
    "Total agora: " + money(terms.total),
    "Instalação: " + money(line.setup_price),
    line.period
      ? "Renovação: " + money(line.renewal) + " · " + (periods[line.period] ?? line.period)
      : "Pagamento único",
    instruction + " Oferta válida por 30 minutos.",
  ].join("\n");
}
export async function offer(
  org: string,
  conv: string,
  contact: string,
  input: { id: number; period?: string; domain?: string },
) {
  const { conf } = await service(org);
  if (!conf.saleProducts.includes(input.id))
    throw new FenceError("Produto indisponível para venda.");
  const link = await binding(org, contact, conf.baseUrl);
  if (!link) throw new FenceError("Confirme o vínculo do cliente.", 409);
  const item: Item = {
    product_id: input.id,
    quantity: 1,
    period: input.period,
  };
  if (input.domain) {
    const [name, ...suffix] = input.domain.toLowerCase().split(".");
    item.config = {
      domain: {
        action: "owndomain",
        owndomain_sld: name!,
        owndomain_tld: "." + suffix.join("."),
      },
    };
  }
  const terms = await quote(
    { baseUrl: conf.baseUrl, key: decryptSecret(conf.apiKey) },
    link.clientId,
    item,
  );
  const sql = getSql(),
    code = randomBytes(6).toString("hex");
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${conv},0))`;
    await tx`update portal_offer set state='replaced' where conversation_id=${conv} and state='offered'`;
    const inserted =
      await tx`insert into portal_offer(code,conversation_id,base_url,client_id,product_id,item,terms,state)
      values(${code},${conv},${conf.baseUrl},${link.clientId},${input.id},${JSON.stringify(item)}::jsonb,${JSON.stringify(terms)}::jsonb,'offered') on conflict do nothing returning code`;
    if (!inserted.length)
      throw new FenceError(
        "Há uma contratação em processamento ou revisão.",
        409,
      );
  });
  try {
    const buttonText = formatOffer(terms, "Para contratar, toque em Confirmar.", input.domain);
    await sendText({
      uazapiHistoryText: buttonText,
      organizationId: org,
      conversationId: conv,
      text: formatOffer(terms, "Para contratar, responda CONFIRMAR " + code + ".", input.domain),
      uazapiButtons: {
        type: "buttons",
        text: buttonText,
        buttons: [{ text: "Confirmar", id: "wp-offer-" + code, type: "REPLY" }],
      },
    });
  } catch (e) {
    await sql`update portal_offer set state='failed' where code=${code} and state='offered'`;
    throw e;
  }
  return {
    sent: true,
    description:
      "A cotação foi enviada. Aguarde o aceite do cliente no WhatsApp.",
  };
}
export async function availableProducts(
  base: string,
  ids: number[],
  page: number,
) {
  const data = list.parse(
    await guest(base, "product/get_list", { page, per_page: 50 }),
  );
  return {
    pages: data.pages,
    items: data.list
      .filter((r) => ids.includes(Number(r.id)))
      .map((r) => ({ id: r.id, title: r.title, pricing: r.pricing })),
  };
}

async function processOrders() {
  const sql = getSql();
  const jobs =
    await sql`update portal_offer set state='processing' where code in
    (select code from portal_offer where state='accepted' order by created limit 10 for update skip locked) returning *`;
  for (const job of jobs) {
    try {
      const [c] =
        await sql`select organization_id,contact_id from conversation where id=${job.conversation_id} and not archived and not is_test and channel='whatsapp'`;
      if (!c) throw new Error();
      const { conf } = await service(c.organization_id);
      const link = await binding(c.organization_id, c.contact_id, conf.baseUrl);
      if (
        conf.baseUrl !== job.base_url ||
        link?.clientId !== job.client_id ||
        !conf.saleProducts.includes(job.product_id)
      )
        throw new Error();
      const access = { baseUrl: conf.baseUrl, key: decryptSecret(conf.apiKey) };
      const terms = await quote(access, job.client_id, job.item);
      if (!isDeepStrictEqual(terms, job.terms)) {
        await sql`update portal_offer set state='expired' where code=${job.code}`;
        const d = job.item.config?.domain;
        await offer(c.organization_id, job.conversation_id, c.contact_id, {
          id: job.product_id,
          period: job.item.period,
          domain: d ? d.owndomain_sld + d.owndomain_tld : undefined,
        });
        continue;
      }
      const result = z
        .object({
          order_ids: z.array(positive).min(1),
          invoice_id: positive.nullable(),
        })
        .parse(
          await call(access, "order/create_many", {
            client_id: job.client_id,
            items: [job.item],
            invoice: true,
            activate: false,
            use_credit: false,
            mark_invoice_paid: false,
          }),
        );
      await sql`update portal_offer set state='created',order_ids=${JSON.stringify(result.order_ids)}::jsonb,invoice_id=${result.invoice_id} where code=${job.code}`;
      await sql`update portal_case set state='purchased',finished=now() where conversation_id=${job.conversation_id} and base_url=${conf.baseUrl} and state='waiting' and not asked and last_in<=${job.created}`;
      let url: null | string = null;
      if (result.invoice_id) {
        const inv = row.parse(
          await call(access, "invoice/get", { id: result.invoice_id }),
        );
        if (
          Number(inv.id) === result.invoice_id &&
          Number(inv.client_id) === job.client_id
        )
          url = invoiceLink(conf.baseUrl, inv);
      }
      const message =
        "Contratação registrada. Pedido #" + result.order_ids.join(", #") + ".";
      await send(
        c.organization_id,
        job.conversation_id,
        message +
          (url
            ? " Pagar fatura: " + url
            : " Acompanhe pela Área de clientes WordPane."),
        url ? [{ type: "URL", text: "Pagar fatura", id: url }] : undefined,
      );
      await sql`update portal_offer set state='done' where code=${job.code}`;
    } catch {
      await sql`update portal_offer set state='review',detail='Confira o pedido e o envio no portal antes de repetir a operação.' where code=${job.code} and state in ('processing','created')`;
    }
  }
}
const survey =
  "Isso resolveu sua dúvida? Responda “Sim, resolveu” ou “Ainda preciso de ajuda”.";
async function processSupport() {
  const sql = getSql();
  const jobs = await sql`select p.*,p.started<=now()-interval '1 hour' as overdue,c.organization_id,c.contact_id,f.helpdesk_id
    from portal_case p join conversation c on c.id=p.conversation_id join clientfence_connection f on f.organization_id=c.organization_id
    where p.finished is null and f.enabled and f.base_url=p.base_url and f.helpdesk_id is not null and not c.archived
    and (p.state in ('due','ask') or (p.state='waiting' and (p.started<=now()-interval '1 hour' or (not p.asked and exists
      (select 1 from message m where m.conversation_id=c.id and m.created_at>=p.started and m.direction='out' and m.origin in ('operator','manual') and m.status in ('sent','delivered','read'))
      and not exists(select 1 from portal_offer o where o.conversation_id=c.id and o.created>=p.started)))))
    order by p.started limit 40`;
  for (const j of jobs) {
    const due =
      j.state === "due" ||
      j.overdue;
    const [claim] =
      await sql`update portal_case set state=${due ? "opening" : "asking"},asked=asked or ${!due}
      where id=${j.id} and state=${j.state} and finished is null returning id`;
    if (!claim) continue;
    try {
      if (!due) {
        await send(
          j.organization_id,
          j.conversation_id,
          survey,
          ["Sim, resolveu", "Ainda preciso de ajuda"].map((text) => ({
            type: "REPLY",
            text,
            id: text,
          })),
        );
        await sql`update portal_case set state='waiting' where id=${j.id} and state='asking'`;
        continue;
      }
      const { conf } = await service(j.organization_id);
      const link = await binding(j.organization_id, j.contact_id, conf.baseUrl);
      if (!link) {
        await sql`update portal_case set state='needs_link' where id=${j.id}`;
        continue;
      }
      if (conf.baseUrl !== j.base_url || !conf.helpdeskId) throw new Error();
      const history =
        await sql`select direction,text,type from message where conversation_id=${j.conversation_id} and created_at>=${j.started} and
        (direction='in' or status in ('sent','delivered','read')) and type in ('text','audio','image','video','document','interactive','button','location','contacts') order by created_at,id limit 80`;
      const content = history
        .map(
          (m) =>
            (m.direction === "in" ? "Cliente" : "Atendimento") +
            ": " +
            (m.text || "[" + m.type + "]"),
        )
        .join("\n")
        .slice(0, 45000);
      const ticket = positive.parse(
        await call(
          { baseUrl: conf.baseUrl, key: decryptSecret(conf.apiKey) },
          "support/ticket_create",
          {
            client_id: link.clientId,
            support_helpdesk_id: conf.helpdeskId,
            status: "open",
            subject:
              "WhatsApp · " +
              String(
                history.find((m) => m.direction === "in")?.text ||
                  "Solicitação de atendimento",
              ).slice(0, 110),
            content,
          },
        ),
      );
      await sql`update portal_case set ticket_id=${ticket},state='notifying' where id=${j.id}`;
      await send(
        j.organization_id,
        j.conversation_id,
        "Abri o chamado #" +
          ticket +
          " na Área de clientes WordPane. Nossa equipe vai revisar sua solicitação e responder por lá assim que possível.",
      );
      await sql`update portal_case set state='ticketed' where id=${j.id}`;
    } catch {
      if (!due) {
        await sql`update portal_case set state='waiting' where id=${j.id} and state='asking'`;
        continue;
      }
      await sql`update portal_case set state='review',detail='Confira o vínculo, o chamado e o aviso ao cliente.' where id=${j.id}`;
    }
  }
}
let running = false;
export async function tickPortal() {
  if (running) return;
  running = true;
  try {
    const sql = getSql();
    await sql`update portal_case set state='due' from conversation c join clientfence_link l on l.contact_id=c.contact_id and l.organization_id=c.organization_id where portal_case.conversation_id=c.id and portal_case.base_url=l.base_url and portal_case.state='needs_link'`;
    await sql`update portal_case set state=case when state='asking' then 'waiting' else 'review' end where state in ('asking','opening','notifying') and changed<now()-interval '5 minutes'`;
    await sql`update portal_offer set state='review' where state in ('processing','created') and changed<now()-interval '5 minutes'`;
    await Promise.all([processSupport(), processOrders()]);
  } finally {
    running = false;
  }
}
export function startPortal() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  setInterval(
    () =>
      void tickPortal().catch(() =>
        console.error("[portal] Falha ao processar automações."),
      ),
    10000,
  ).unref();
}
