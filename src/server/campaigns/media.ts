import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

export async function campaignAsset(org: string, id: string) {
  const media = schema.mediaAsset;
  const [asset] = await getDb().select().from(media).where(and(
    eq(media.organizationId, org), eq(media.id, id), eq(media.fetchStatus, "available"),
    sql`${media.payload}->>'source' = 'campaign-upload'`,
  ));
  return asset;
}
