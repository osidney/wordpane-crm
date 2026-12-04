import { getSql } from "@/lib/db";

export async function prospectingEnabled(org: string): Promise<boolean> {
  const rows =
    await getSql()`select 1 from settings_module where organization_id=${org} and module='prospecting'`;
  return rows.length > 0;
}
