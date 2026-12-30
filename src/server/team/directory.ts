import { asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { profilePhoto } from "@/server/profile-photo";
import { scoped } from "@/lib/db/tenant";
import type { TeamDirectory } from "@/lib/work-queue";
import { active, canReceiveInboxEmail, emailRecipientFields } from "./access";

export async function teamDirectory(org: string, userId: string, photos=false, mode: "all" | "inbox" = "all"): Promise<TeamDirectory> {
  const { member, user } = schema;
  // A caixa também usa o diretório para identificar responsáveis antigos e conceder leitura.
  const rows = await getDb().select({
    id: member.id, name: user.name, userId: user.id,
    ...(mode === "inbox" ? {
      operator: sql<boolean>`coalesce(${active(org, true)}, false)`,
      ...emailRecipientFields(org),
    } : {}),
  })
    .from(member).innerJoin(user, eq(user.id, member.userId))
    .where(scoped(member.organizationId, org)).orderBy(asc(user.name));
  const images = photos ? await memberPhotos(org,new Set(rows.map(r=>r.id))) : {};
  return { current: rows.find(row => row.userId === userId)?.id ?? "",
    ...(mode === "inbox" ? {
      inboxOperators: rows.filter(row => row.operator).map(row => row.id),
      inboxEmailOperators: rows.filter(row => row.operator && canReceiveInboxEmail(row)).map(row => row.id),
    } : {}),
    members: rows.map(({id, name}) => ({id, name,...(photos?{photo:images[id]}:{})})) };
}

/** Resolve fotos uma vez por responsável, sem expor e-mails ou repetir imagens nos cards. */
export async function memberPhotos(org: string, memberIds: Set<string>) {
  if (!memberIds.size) return {};
  const { member, user } = schema;
  const rows = await getDb()
    .select({ id: member.id, email: user.email, image: user.image })
    .from(member).innerJoin(user, eq(user.id, member.userId))
    .where(scoped(member.organizationId, org, inArray(member.id, [...memberIds])));
  return Object.fromEntries(rows.map(row => [row.id, profilePhoto(row.email, row.image)]));
}
