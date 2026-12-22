import { getSql } from "@/lib/db";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { providers, type Provider } from "@/lib/marketing";
import { z } from "zod";

export const filters = z
  .object({
    days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
    currency: z.string().regex(/^[A-Z]{3}$/),
    provider: z.enum(providers).optional(),
    account: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,110}$/)
      .optional(),
  })
  .refine((f) => !f.account || !!f.provider);
export async function marketingEnabled(org: string) {
  return !!(
    await getSql()`select 1 from settings_module where organization_id=${org} and module='marketing'`
  )[0];
}
export async function marketingOwner() {
  const s = await getSessionOrNull();
  if (
    s?.role !== "owner" ||
    !canUseModule(s, "marketing", true) ||
    !(await marketingEnabled(s.organizationId))
  )
    return null;
  return s;
}
export async function accountList(org: string) {
  const rows =
    await getSql()`select source,provider,account_id as id,name,currency,timezone,synced_at,sync_error from marketing_account where organization_id=${org} and enabled order by provider,name`;
  return rows.map((r) => ({
    id: String(r.id),
    source: r.source as "direct" | "zernio",
    name: String(r.name),
    provider: r.provider as Provider,
    currency: String(r.currency),
    timezone: String(r.timezone),
    syncedAt: r.synced_at ? new Date(r.synced_at).toISOString() : null,
    error: r.sync_error as string | null,
  }));
}
