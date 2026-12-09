import { getSql } from "@/lib/db";

export async function followupEnabled(org: string) {
  const [installed] = await getSql()`select 1 from settings_module where organization_id=${org} and module='followup'`;
  return !!installed;
}
