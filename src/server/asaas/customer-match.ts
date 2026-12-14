import { z } from "zod";
import { BillingError, customerSchema, requestAsaas, type Access } from "./client";

const rowSchema = customerSchema.extend({
  deleted: z.boolean().optional(),
  externalReference: z.string().nullish(),
  dateCreated: z.string().nullish(),
  email: z.string().nullish(),
  phone: z.string().nullish(),
  mobilePhone: z.string().nullish(),
});
const pageSchema = z.object({ data: z.array(rowSchema), hasMore: z.boolean().optional() });
type Row = z.infer<typeof rowSchema>;

export class CustomerChoice extends BillingError {
  chargeId?: string;
  constructor(readonly options: {id:string; label:string}[], readonly lastFour:string) {
    super("Escolha o cadastro do Asaas para este documento.");
  }
}

export async function matchCustomer(access: Access, document: string, key: string, selected?: string) {
  const matches = new Map<string, Row>();
  let offset = 0;
  for (;;) {
    const page = await requestAsaas(access,
      "/customers?limit=100&cpfCnpj=" + encodeURIComponent(document) + "&offset=" + offset, pageSchema);
    for (const row of page.data) {
      if (row.deleted) continue;
      if (row.cpfCnpj.replace(/\D/g, "") !== document)
        throw new BillingError("O documento retornado pelo Asaas diverge do informado. Confira o cadastro.");
      matches.set(row.id, row);
    }
    if (!page.hasMore) break;
    offset += page.data.length;
    if (!page.data.length || offset >= 1000)
      throw new BillingError("O Asaas não confirmou a lista completa de cadastros. Tente novamente.");
  }
  if (selected) {
    if (matches.has(selected)) return selected;
    throw new BillingError("O cadastro escolhido mudou. Consulte a tentativa novamente.");
  }
  const rows = [...matches.values()];
  if (rows.length < 2) return rows[0]?.id;
  const linked = rows.filter(row => row.externalReference === key);
  if (linked.length === 1) return linked[0]!.id;
  throw new CustomerChoice(rows.map(row => {
    const phone = (row.mobilePhone || row.phone || "").replace(/\D/g, "").slice(-4);
    const date = row.dateCreated?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    return { id: row.id, label: [
      row.id, date && "Criado em " + date.split("-").reverse().join("/"),
      phone && "Telefone final " + phone, row.email && "E-mail " + row.email[0] + "***",
    ].filter(Boolean).join(" · ") };
  }), document.slice(-4));
}
