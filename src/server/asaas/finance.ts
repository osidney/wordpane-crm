import { z } from "zod";
import { getSql } from "@/lib/db";
import { financeState, type FinanceRow } from "@/lib/finance-ledger";
import { BillingError, invoiceUrl, requestAsaas } from "./client";
import { activeAccess, subscription } from "./subscriptions";
import { invoiceHref, todayInBrazil } from "./types";
import { readPayer } from "./recurring-recipient";

const invoice = z.object({
  id: z.string(),
  value: z.number(),
  status: z.string(),
  dueDate: z.string(),
  invoiceUrl: z.string().nullish(),
  description: z.string().nullish(),
  customer: z.string().optional(),
  deleted: z.boolean().optional(),
  subscription: z.string().nullish(),
});
const invoicePage = z.object({ data: z.array(invoice), hasMore: z.boolean() });
export async function selectFinanceItem(
  org: string,
  environment: string,
  id: string,
  remove: boolean,
) {
  const access = await activeAccess(org, environment);
  const sql = getSql();
  if (remove) {
    await sql`delete from finance_selection where organization_id=${org} and environment=${environment} and provider_id=${id}`;
    return;
  }
  const item = id.startsWith("sub_")
    ? await requestAsaas(
        access,
        "/subscriptions/" + encodeURIComponent(id),
        subscription,
      )
    : await requestAsaas(
        access,
        "/payments/" + encodeURIComponent(id),
        invoice,
      );
  if (item.id !== id)
    throw new BillingError("Identificador divergente no Asaas.");
  const title = item.description || id;
  await sql`insert into finance_selection (organization_id,environment,provider_id,title) values (${org},${environment},${id},${title}) on conflict do nothing`;
}
export async function financeLedger(org: string) {
  const access = await activeAccess(org);
  const sql = getSql(),
    env = access.environment,
    today = todayInBrazil();
  const simulated = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const href = (url?: string | null) => invoiceHref(invoiceUrl(url), simulated);
  const [charges, subs, choices] = await Promise.all([
    sql`select c.*,coalesce(p.name,'Contato') as name, exists(select 1 from crm_proposal pr where pr.organization_id=c.organization_id and pr.id::text=c.id) as proposal
      from asaas_charge c left join conversation v on v.organization_id=c.organization_id and v.id=c.conversation_id left join contact p on p.organization_id=c.organization_id and p.id=v.contact_id
      where c.organization_id=${org} and c.environment=${env}`,
    sql`select provider_id,client_name,description,lead_id from recurring_billing where organization_id=${org} and environment=${env} and provider_id is not null`,
    sql<
      { id: string; title: string }[]
    >`select provider_id as id,title from finance_selection where organization_id=${org} and environment=${env} order by title`,
  ]);
  const rows = new Map<string, FinanceRow>();
  for (const c of charges)
    rows.set(c.provider_id || c.id, {
      id: c.provider_id || c.id,
      title: c.description,
      name: c.name,
      due: c.due_date,
      cents: c.amount_cents,
      kind: "Avulsa",
      origin: c.proposal ? "Proposta" : "CRM",
      state: financeState(c.payment_status, c.due_date, today, c.create_state),
      invoice: href(c.invoice_url),
      lead: c.lead_id,
      subscription: null,
    });
  const localSubs = new Map(subs.map((s) => [s.provider_id, s]));
  const ids = [
    ...new Set([...localSubs.keys(), ...choices.map((c) => c.id)]),
  ] as string[];
  const failures: string[] = [];
  for (let i = 0; i < ids.length; i += 5) {
    await Promise.all(
      ids.slice(i, i + 5).map(async (id) => {
        const local = localSubs.get(id),
          recurring = id.startsWith("sub_");
        try {
          if (!recurring && rows.has(id)) return;
          const payments: z.infer<typeof invoice>[] = [];
          if (recurring) {
            let offset = 0;
            for (;;) {
              const page = await requestAsaas(
                access,
                "/subscriptions/" +
                  encodeURIComponent(id) +
                  "/payments?limit=100&offset=" +
                  offset,
                invoicePage,
              );
              payments.push(...page.data);
              if (!page.hasMore) break;
              if (!page.data.length)
                throw new BillingError("Lista incompleta.");
              offset += page.data.length;
            }
          } else {
            payments.push(
              await requestAsaas(
                access,
                "/payments/" + encodeURIComponent(id),
                invoice,
              ),
            );
          }
          let name = local?.client_name;
          const customer = payments[0]?.customer;
          if (!name && customer) {
            try {
              name = (await readPayer(org, access, customer)).name;
            } catch {
              name = customer;
            }
          }
          for (const p of payments) {
            const subId = recurring ? id : p.subscription || null;
            const existing = rows.get(p.id);
            if (existing && (existing.origin !== "Asaas" || !recurring))
              continue;
            rows.set(p.id, {
              id: p.id,
              title:
                p.description ||
                local?.description ||
                choices.find((c) => c.id === id)?.title ||
                "Fatura",
              name: name || "Pagador Asaas",
              due: p.dueDate,
              cents: Math.round(p.value * 100),
              kind: subId ? "Recorrente" : "Avulsa",
              origin: local ? "CRM" : "Asaas",
              state: financeState(
                p.deleted ? "DELETED" : p.status,
                p.dueDate,
                today,
              ),
              invoice: href(p.invoiceUrl),
              lead: local?.lead_id || null,
              subscription:
                recurring || (subId && ids.includes(subId)) ? subId : null,
            });
          }
        } catch {
          failures.push(id);
        }
      }),
    );
  }
  return {
    environment: env,
    simulated,
    today,
    choices,
    failures,
    rows: [...rows.values()].sort(
      (a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id),
    ),
  };
}
