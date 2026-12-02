import { uazKey, uazAddress } from "@/lib/uaz-account";
import { unstable_cache } from "next/cache";
import { desc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { uazCredentials } from "@/server/uazapi/settings";
import { uazRequest } from "@/server/uazapi/client";
import { zernioFetch } from "@/server/zernio";

const pageSchema = z.object({
  data: z.array(z.object({ accountId: z.string(), participantId: z.string().nullish(), participantPicture: z.string().nullish() })),
  pagination: z.object({ nextCursor: z.string().nullish(), hasMore: z.boolean().optional() }).nullish(),
});

async function instagramPhoto(org: string, id: string) {
  const credentials = await getInstagramCredentialsByOrg(org);
  if (!credentials || credentials.status !== "connected") return null;
  if (credentials.source === "meta") {
    if (!/^\d+$/.test(id)) return null;
    const host = process.env.IG_GRAPH_BASE_URL ?? "https://graph.instagram.com";
    const version = process.env.META_GRAPH_API_VERSION ?? "v25.0";
    const res = await fetch(`${host}/${version}/${id}?fields=profile_pic`, {
      headers: { Authorization: `Bearer ${credentials.token}` }, redirect: "error", signal: AbortSignal.timeout(6000), cache: "no-store",
    });
    if (!res.ok) return null;
    return z.object({ profile_pic: z.string().nullish() }).parse(await res.json()).profile_pic;
  }
  const accountId = credentials.accountRef;
  if (!accountId) return null;
  let cursor = "";
  const seen = new Set<string>();
  while (!seen.has(cursor)) {
    seen.add(cursor);
    const query = new URLSearchParams({ accountId, platform: "instagram", limit: "100" });
    if (cursor) query.set("cursor", cursor);
    const page = await unstable_cache(async () => pageSchema.parse(await zernioFetch("/inbox/conversations?" + query, {
      token: credentials.token, timeoutMs: 6000,
    })), ["instagram-photo-page", org, accountId, cursor], { revalidate: 900 })();
    const match = page.data.find(t => t.accountId === accountId && t.participantId === id);
    if (match) return match.participantPicture;
    if (!page.pagination?.nextCursor || page.pagination.hasMore === false) break;
    cursor = page.pagination.nextCursor;
  }
  return null;
}

export const contactPhoto = unstable_cache(async (org: string, id: string) => {
  const c = schema.contact, t = schema.conversation;
  const [row] = await getDb().select({ identity: c.waIdentity, phone: c.phone, channel: c.channel })
    .from(c).leftJoin(t, scoped(t.organizationId, org, eq(t.contactId, c.id)))
    .where(scoped(c.organizationId, org, eq(c.id, id), or(isNull(t.id), eq(t.isTest, false)))).orderBy(desc(t.lastMessageAt)).limit(1);
  if (!row) return null;
  let picture: string | null | undefined;
  if (row.channel === "instagram" && row.identity.startsWith("ig:")) {
    picture = await instagramPhoto(org, row.identity.slice(3));
  } else if (row.channel === "whatsapp") {
    const number = row.phone || uazAddress(row.identity).match(/^(\d+@lid)$/)?.[1];
    const access = number && await uazCredentials(org, uazKey(row.identity));
    if (!access || !number) return null;
    const data = await uazRequest(access, "/chat/avatar", { number, preview: true });
    picture = z.object({ url: z.string() }).parse(data).url;
  }
  if (!picture) return null;
  const url = new URL(picture);
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  return url.href;
}, ["contact-photo-v1"], { revalidate: 600 });
