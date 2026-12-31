import { getSql } from "@/lib/db";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import type { SessionContext } from "@/lib/auth/session";
import { needsConversationFilter, canUseModule } from "@/lib/auth/crm-access";
import { commerceAdmin, fiscalEnabled } from "@/server/commerce-access";
import type {
  InterChargeView,
  InterPayer,
  InterDashboardData,
} from "@/lib/inter";
import { payable } from "./payable";
import { linkUrl } from "./identity";
import { InterProblem } from "./access";
import { connection, connectionView } from "./connections";
import { interLocal } from "./flag";

export type ChargeRow = {
  id: string;
  contact_id: string;
  organization_id: string;
  environment: InterChargeView["environment"];
  simulated: boolean;
  request_id: string;
  signature: string;
  provider_id: string | null;
  reference: string;
  amount_cents: number;
  due_date: string;
  description: string;
  payer: EncryptedValue;
  document_hash: string;
  payer_name: string;
  state: InterChargeView["state"];
  method: InterChargeView["method"];
  paid_at: Date | string | null;
  paid_day: string | null;
  payable: boolean;
  issue: string | null;
  payment_codes: EncryptedValue | null;
  has_pix: boolean;
  attempts: number;
};
export const getPayer = (row: ChargeRow) =>
  JSON.parse(decryptSecret(row.payer)) as InterPayer;
export async function listCharges(
  s: SessionContext,
  params: URLSearchParams,
  id?: string,
): Promise<InterDashboardData> {
  const org = s.organizationId,
    sql = getSql(),
    pageSize = 15,
    canConfigure = commerceAdmin(s);
  const canWrite = canUseModule(s, "finance", true);
  const local = interLocal();
  const [conn, fiscal] = await Promise.all([
    connection(org),
    canConfigure && fiscalEnabled(org),
  ]);
  const page = Math.min(
    10000,
    Math.max(1, parseInt(params.get("page") || "1") || 1),
  );
  const q = params.get("q")?.trim().slice(0, 100) || "",
    state = params.get("state");
  const restricted = needsConversationFilter(s) ? s.access : null;
  const scope = restricted
    ? sql`and crm_can_read_contact(b.organization_id,b.contact_id,${restricted.memberId},${restricted.policy?.scope ?? "all"},${restricted.policy?.triage ?? true})`
    : sql``;
  const rows = await sql<
    (ChargeRow & { total: number; invoice_id: string | null })[]
  >`
 select b.*,b.due_date::text as due_date,b.paid_on::text as paid_day,${payable(sql)} as payable,count(*) over()::int as total,
 (select f.id from fiscal_invoice f where f.organization_id=b.organization_id and f.environment=b.environment and f.payment_ref='inter:'||b.id limit 1) invoice_id
 from inter_charge b where b.organization_id=${org} and b.simulated=${local}
 ${scope}
 ${id ? sql`and b.id=${id}` : conn ? sql`and b.environment=${conn.environment}` : sql``}
 ${q ? sql`and strpos(lower(concat_ws(' ',b.payer_name,b.description,b.reference)),lower(${q}))>0` : sql``}
 ${state && state !== "all" ? sql`and b.state=${state}` : sql``}
 order by b.created_at desc,b.id limit ${pageSize} offset ${(page - 1) * pageSize}`;
  const charges = rows.map((r): InterChargeView => {
    const payer = canWrite ? getPayer(r) : null;
    return {
      id: r.id,
      reference: r.reference,
      contactId: r.contact_id,
      payerName: r.payer_name,
      phone: payer?.phone || null,
      email: payer?.email || null,
      description: r.description,
      dueDate: r.due_date,
      amountCents: r.amount_cents,
      environment: r.environment,
      state: r.state,
      method: r.method,
      paidAt:
        r.paid_day ?? (r.paid_at ? new Date(r.paid_at).toISOString() : null),
      link: canWrite && r.payable ? linkUrl(org, r.id) : null,
      issue: r.issue,
      invoiceId: fiscal ? r.invoice_id : null,
      hasPix: r.has_pix,
    };
  });
  return {
    connection: connectionView(conn, canConfigure),
    charges,
    total: rows[0]?.total ?? 0,
    pageSize,
    canConfigure,
    canWrite,
    fiscal,
    local,
  };
}
export async function getCharge(s: SessionContext, id: string) {
  const [row] = (await listCharges(s, new URLSearchParams(), id)).charges;
  if (!row) throw new InterProblem("Cobrança não encontrada.", 404);
  return row;
}
