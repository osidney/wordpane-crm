import { getSql } from "@/lib/db";

export async function interEnabled(org: string) {
  return !!(await getSql()`select 1 from settings_module where organization_id=${org} and module='inter'`)[0];
}

export const interLocal = () => process.env.WORDPANE_LOCAL_SIMULATOR === "1";
