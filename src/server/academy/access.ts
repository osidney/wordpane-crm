import { getSql } from "@/lib/db";

export async function academyEnabled(org: string): Promise<boolean> {
  const [row] =
    await getSql()`select 1 from settings_module where organization_id=${org} and module='academy'`;
  return !!row;
}
