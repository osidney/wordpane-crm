import { getSql } from "@/lib/db";
export async function canPublishSocial(org: string) {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return true;
  if (process.env.MARKETING_SOCIAL_WRITES === "0") return false;
  const [row] =
    await getSql()`select enabled from marketing_social_permission where organization_id=${org}`;
  return row
    ? row.enabled === true
    : process.env.MARKETING_SOCIAL_WRITES === "1";
}
