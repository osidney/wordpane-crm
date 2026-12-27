import {
  savedInstagramPhoto,
  saveCommentPictures,
} from "./marketing/comment-pictures";
import { uazKey, uazAddress } from "@/lib/uaz-account";
import { unstable_cache } from "next/cache";
import { desc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  getInstagramCredentialsByOrg,
  type InstagramCredentials,
} from "@/server/instagram/credentials";
import { uazCredentials } from "@/server/uazapi/settings";
import { uazRequest } from "@/server/uazapi/client";
import { zernioFetch } from "@/server/zernio";

const pageSchema = z.object({
  data: z.array(
    z.object({
      accountId: z.string(),
      participantId: z.string().nullish(),
      participantName: z.string().nullish(),
      participantUsername: z.string().nullish(),
      participantPicture: z.string().nullish(),
    }),
  ),
  pagination: z
    .object({
      nextCursor: z.string().nullish(),
      hasMore: z.boolean().optional(),
    })
    .nullish(),
});

type Pages = Map<string, Promise<z.infer<typeof pageSchema>>>;

export async function instagramProfile(
  credentials: InstagramCredentials,
  id: string,
  pages: Pages = new Map(),
) {
  const org = credentials.organizationId;
  if (credentials.source === "meta") {
    if (!/^\d+$/.test(id)) return null;
    return unstable_cache(
      async () => {
        const host =
          process.env.IG_GRAPH_BASE_URL ?? "https://graph.instagram.com";
        const version = process.env.META_GRAPH_API_VERSION ?? "v25.0";
        const res = await fetch(
          `${host}/${version}/${id}?fields=profile_pic,username,name`,
          {
            headers: { Authorization: `Bearer ${credentials.token}` },
            redirect: "error",
            signal: AbortSignal.timeout(6000),
            cache: "no-store",
          },
        );
        if (!res.ok) return null;
        const profile = z
          .object({
            profile_pic: z.string().nullish(),
            name: z.string().nullish(),
            username: z.string().nullish(),
          })
          .parse(await res.json());
        return {
          photo: profile.profile_pic,
          username: profile.username,
          name: profile.name,
        };
      },
      ["ig-directory-profile", org, credentials.igUserId, id],
      { revalidate: 900 },
    )();
  }
  const accountId = credentials.accountRef;
  if (!accountId) return null;
  let cursor = "";
  const seen = new Set<string>();
  while (!seen.has(cursor)) {
    seen.add(cursor);
    const query = new URLSearchParams({
      accountId,
      platform: "instagram",
      limit: "100",
    });
    if (cursor) query.set("cursor", cursor);
    if (!pages.has(cursor)) {
      pages.set(
        cursor,
        unstable_cache(
          async () =>
            pageSchema.parse(
              await zernioFetch("/inbox/conversations?" + query, {
                token: credentials.token,
                timeoutMs: 6000,
              }),
            ),
          ["instagram-directory-page", org, accountId, cursor],
          { revalidate: 60 },
        )(),
      );
    }
    const page = await pages.get(cursor)!;
    const match = page.data.find(
      (t) => t.accountId === accountId && t.participantId === id,
    );
    if (match) {
      if (match.participantPicture)
        await saveCommentPictures(org, accountId, [
          { participantId: id, participantPicture: match.participantPicture },
        ]).catch(() => {});
      return {
        photo: match.participantPicture,
        username: match.participantUsername,
        name: match.participantName,
      };
    }
    if (!page.pagination?.nextCursor || page.pagination.hasMore === false)
      break;
    cursor = page.pagination.nextCursor;
  }
  return null;
}

export async function contactPhoto(org: string, id: string) {
  const c = schema.contact,
    t = schema.conversation;
  const [row] = await getDb()
    .select({ identity: c.waIdentity, phone: c.phone, channel: c.channel })
    .from(c)
    .leftJoin(t, scoped(t.organizationId, org, eq(t.contactId, c.id)))
    .where(
      scoped(
        c.organizationId,
        org,
        eq(c.id, id),
        or(isNull(t.id), eq(t.isTest, false)),
      ),
    )
    .orderBy(desc(t.lastMessageAt))
    .limit(1);
  if (!row) return null;
  let picture: string | null | undefined;
  if (row.channel === "instagram" && row.identity.startsWith("ig:")) {
    const credentials = await getInstagramCredentialsByOrg(org);
    if (credentials?.status === "connected") {
      const participant = row.identity.slice(3);
      if (credentials.source === "zernio" && credentials.accountRef) {
        const saved = await savedInstagramPhoto(
          org,
          credentials.accountRef,
          participant,
        ).catch(() => undefined);
        if (saved) return saved;
      }
      picture = (await instagramProfile(credentials, participant))?.photo;
    }
  } else if (row.channel === "whatsapp" && !row.identity.startsWith("wame:")) {
    picture = await whatsappPhoto(org, row.identity, row.phone);
  }
  if (!picture) return null;
  const url = new URL(picture);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return null;
  return url.href;
}

const whatsappPhoto = unstable_cache(
  async (org: string, identity: string, phone: string | null) => {
    const number = phone || uazAddress(identity).match(/^(\d+@lid)$/)?.[1];
    const access = number && (await uazCredentials(org, uazKey(identity)));
    if (!access || !number) return null;
    const data = await uazRequest(access, "/chat/avatar", {
      number,
      preview: true,
    });
    return z.object({ url: z.string() }).parse(data).url;
  },
  ["whatsapp-contact-photo"],
  { revalidate: 600 },
);
