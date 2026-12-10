import { getSql } from "@/lib/db";

export const zernioLegacyInboxEnabled = () => process.env.ZERNIO_INBOX === "on";

export async function zernioModuleActive(org: string) {
  const [row] = await getSql()`select 1 from settings_module where organization_id=${org} and module='zernio'`;
  return Boolean(row);
}

export async function extraInboxEnabled(org: string) {
  return zernioLegacyInboxEnabled() || await zernioModuleActive(org);
}
