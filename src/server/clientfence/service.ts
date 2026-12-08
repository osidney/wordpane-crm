import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { decryptSecret } from "@/lib/crypto";
import {
  call,
  list,
  row,
  customer,
  invoiceLink,
  ticketLink,
  str,
  FenceError,
  type Row,
} from "./api";
const c = schema.clientfenceConnection,
  l = schema.clientfenceLink;
export async function config(org: string) {
  const [record] = await getDb()
    .select()
    .from(c)
    .where(scoped(c.organizationId, org));
  return record;
}
export async function binding(org: string, id: string, base: string) {
  const [record] = await getDb()
    .select()
    .from(l)
    .where(
      scoped(l.organizationId, org, eq(l.contactId, id), eq(l.baseUrl, base))
    );
  return record;
}
export async function service(org: string) {
  const conf = await config(org);
  if (!conf?.enabled) throw new FenceError("Módulo desativado.", 404);
  const access = { baseUrl: conf.baseUrl, key: decryptSecret(conf.apiKey) };
  async function client(id: number) {
    const r = row.parse(await call(access, "client/get", { id }));
    if (Number(r.id) !== id)
      throw new FenceError("Cliente não encontrado.", 404);
    return r;
  }
  return {
    conf,
    client,
    async search(query: string) {
      const data = list.parse(
        await call(access, "client/get_list", { search: query, per_page: 12 })
      );
      return data.list
        .map(customer)
        .filter((r) => Number.isSafeInteger(r.id) && r.id > 0);
    },
    async records(
      id: number,
      kind: "orders" | "invoices" | "tickets",
      page: number,
      filters: { query?: string; status?: string } = {},
    ) {
      const method = (
        {
          orders: "order/get_list",
          invoices: "invoice/get_list",
          tickets: "support/ticket_get_list",
        } as const
      )[kind];
      const result = list.parse(
        await call(access, method, {
          client_id: id,
          page,
          per_page: 10,
          ...(filters.query ? { search: filters.query } : {}),
          ...(kind !== "invoices" && filters.status ? { status: filters.status } : {}),
          ...(kind === "invoices" ? { approved: true, status: "unpaid" } : {}),
        })
      );
      return {
        pages: result.pages,
        items: result.list
          .filter((r) => Number(r.client_id) === id && Number.isSafeInteger(Number(r.id)) && Number(r.id) > 0 &&
            (kind === "invoices" || !filters.status || r.status === filters.status) &&
            (!filters.query || [r.id, r.title, r.subject, r.nr, r.serie_nr].some(value =>
              str(value).toLocaleLowerCase("pt-BR").includes(filters.query!.toLocaleLowerCase("pt-BR")))))
          .map((r) => ({
            id: Number(r.id),
            title: str(
              kind === "invoices"
                ? r.serie_nr || r.nr || r.id
                : kind === "orders"
                  ? r.title
                  : r.subject
            ),
            status: str(r.status),
            date: str(
              kind === "invoices"
                ? r.due_at
                : kind === "orders"
                  ? r.expires_at
                  : r.updated_at
            ).slice(0, 10),
            amount:
              kind === "invoices"
                ? str(r.balance_due ?? r.total)
                : kind === "orders"
                  ? str(r.total ?? r.price)
                  : "",
            period: kind === "orders" ? str(r.period) : "",
            currency: str(r.currency),
            url: kind === "invoices" ? invoiceLink(conf.baseUrl, r) : kind === "tickets" ? ticketLink(conf.baseUrl, Number(r.id)) : null,
          })),
      };
    },
  };
}
export function billingSuggestion(r: Row, documentField: string) {
  const doc = str(r[documentField]).replace(/\D/g, "");
  return {
    name: customer(r).name,
    cpfCnpj: /^(\d{11}|\d{14})$/.test(doc) ? doc : "",
    email: str(r.billing_email) || str(r.email),
    phone: [r.phone_cc, r.phone].map(str).join("").replace(/\D/g, ""),
    address: str(r.address_1),
    complement: str(r.address_2),
    city: str(r.city),
    state: str(r.state),
    postalCode: str(r.postcode),
  };
}

export async function pendingWork(org:string) {
  const {getSql}=await import("@/lib/db");
  return getSql()< {conversation_id:string,label:string,id:string,kind:string,state:string}[] >`
    select w.id,w.kind,w.state,w.conversation_id,concat(k.name,' · ',w.label) as label from (
      select id,'support' as kind,state,conversation_id, started as created,
      case when state='needs_link' then 'Vincular contato ao portal' else coalesce('Chamado #'||ticket_id,'Chamado') end||' · conferir atendimento' as label
      from portal_case where state in ('needs_link','review')
      union all select code,'sale',state,conversation_id,created,'Contratação '||code||' · conferir pedido e fatura'
      from portal_offer where state='review'
    ) w join conversation c on c.id=w.conversation_id join contact k on k.id=c.contact_id where c.organization_id=${org} order by w.created desc limit 100`;
}
