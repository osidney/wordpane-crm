import { z } from "zod";
import type { Entry, Network } from "@/lib/marketing-community";
import { getSql } from "@/lib/db";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { zernioFetch } from "@/server/zernio";

type Row = { post: string; item: Entry & { authorId?: string } };
function photo(input: unknown) {
  if (typeof input !== "string" || input.length > 3000) return;
  try {
    const url = new URL(input);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port
    )
      return url.href;
  } catch {
    return;
  }
}
const participant = z.object({
  accountId: z.string(),
  participantId: z.string().min(1),
  participantPicture: z.string(),
  platform: z.literal("instagram").optional(),
});
const cache = new Map<
  string,
  { expires: number; data: Promise<Map<string, string>> }
>();
// One shared, bounded lookup per active account, never a request per commenter.
async function recentProfiles(org: string, accountId: string) {
  const creds = await getInstagramCredentialsByOrg(org);
  if (
    !creds ||
    creds.source !== "zernio" ||
    creds.accountRef !== accountId ||
    creds.organizationId !== org ||
    creds.status !== "connected"
  )
    return;
  const key = JSON.stringify([org, accountId, creds.id]);
  const now = Date.now();
  for (const [k, c] of cache) if (c.expires <= now) cache.delete(k);
  const existing = cache.get(key);
  if (existing) return existing.data;
  const query = new URLSearchParams({
    accountId,
    platform: "instagram",
    limit: "100",
  });
  const data = zernioFetch("/inbox/conversations?" + query, {
    token: creds.token,
    timeoutMs: 1600,
  })
    .then(async (response) => {
      const profiles = new Map<string, string>();
      const page = z.object({ data: z.array(z.unknown()) }).parse(response);
      for (const value of page.data.slice(0, 100)) {
        const parsed = participant.safeParse(value);
        if (!parsed.success || parsed.data.accountId !== accountId) continue;
        const url = photo(parsed.data.participantPicture);
        if (url && !profiles.has(parsed.data.participantId))
          profiles.set(parsed.data.participantId, url);
      }
      await saveCommentPictures(
        org,
        accountId,
        Array.from(profiles, ([participantId, participantPicture]) => ({
          participantId,
          participantPicture,
        })),
      ).catch(() => {});
      return profiles;
    })
    .catch(() => new Map<string, string>());
  if (cache.size >= 64) cache.delete(cache.keys().next().value!);
  cache.set(key, { expires: now + 60000, data });
  return data;
}
export async function hydrateCommentPictures(
  org: string,
  n: Network,
  rows: Row[],
): Promise<void> {
  const missing = rows.filter(({ item }) => {
    item.picture = photo(item.picture);
    return !item.picture && !item.own;
  });
  if (!missing.length || n.platform !== "instagram") return;
  try {
    const sql = getSql();
    // A missing author ID used to be stored as the comment ID. It cannot identify a profile.
    const events = await sql`with matches as (
 select post_id,external_id,person_photo_url,nullif(nullif(person_id,external_id),'') as person_id
 from instagram_automation_event where organization_id=${org} and connection_key=${"zernio:" + n.id}
 and kind='comment' and comment_deleted_at is null and external_id=any(${missing.map((r) => r.item.id)}::text[]))
 select m.*,p.picture from matches m left join (
 select distinct on(person_id) person_id,person_photo_url as picture from instagram_automation_event
 where organization_id=${org} and connection_key=${"zernio:" + n.id} and kind='comment' and comment_deleted_at is null
 and person_id in (select person_id from matches) and person_id<>external_id and person_photo_url like 'https://%'
 order by person_id,received_at desc) p using(person_id)`;
    const byId = new Map(
      events.map((row) => [
        JSON.stringify([row.post_id, row.external_id]),
        row,
      ]),
    );
    const pending = new Map<Entry, string>();
    for (const { post, item } of missing) {
      const match = byId.get(JSON.stringify([post, item.id]));
      if (
        match?.person_id &&
        item.authorId &&
        match.person_id !== item.authorId
      )
        continue;
      item.picture = photo(match?.person_photo_url) ?? photo(match?.picture);
      const id = item.authorId || match?.person_id;
      if (
        !item.picture &&
        typeof id === "string" &&
        id.trim() &&
        id !== item.id
      )
        pending.set(item, id);
    }
    if (!pending.size) return;
    const profiles = await recentProfiles(org, n.id);
    if (profiles)
      for (const [item, id] of pending) item.picture = profiles.get(id);
  } catch {
    // Avatar enrichment is optional. Keep the comment and its initials if unavailable.
  }
}

export async function savedInstagramPhoto(
  org: string,
  account: string,
  id: string,
) {
  const [row] = await getSql()`select url from instagram_profile_photo
    where organization_id=${org} and account_id=${account} and participant_id=${id}
    and refreshed_at > now()-interval '6 hours'`;
  return photo(row?.url);
}

// A Direct can unlock a photo even when the webhook itself has no image.
export function refreshDirectDirectory(
  org: string,
  account: string,
  credential: string,
) {
  cache.delete(JSON.stringify([org, account, credential]));
  for (const key of scans.keys()) {
    const [tenant, , network] = JSON.parse(key);
    if (tenant === org && network === account) scans.delete(key);
  }
}

// Save the profile even if the first comment has not arrived yet. Never match
// by a display name or handle, which may change owners.
export async function saveCommentPictures(
  org: string,
  account: string,
  rows: { participantId: string; participantPicture: unknown }[],
  source?: string,
) {
  const pictures = new Map<string, string>();
  for (const row of rows) {
    const url = photo(row.participantPicture);
    if (url && row.participantId && !pictures.has(row.participantId))
      pictures.set(row.participantId, url);
  }
  if (!pictures.size) return;
  const sql = getSql();
  await sql`with profiles as (
 select key as uid, value as url from jsonb_each_text(${JSON.stringify(Object.fromEntries(pictures))}::text::jsonb)
 ), saved as (
 insert into instagram_profile_photo(organization_id,account_id,participant_id,url)
 select ${org},${account},uid,url from profiles
 where ${source ?? null}::text is null or exists (select 1 from inbox_comment
 where organization_id=${org} and account_id=${account} and source=${source ?? null} and not hidden)
 order by uid
 on conflict (organization_id,account_id,participant_id) do update set url=excluded.url,refreshed_at=now()
 where instagram_profile_photo.url is distinct from excluded.url or instagram_profile_photo.refreshed_at<now()-interval '30 minutes'
 )
 update inbox_comment c set item=c.item||jsonb_build_object('picture',p.url,'authorId',p.uid)
 from profiles p where c.organization_id=${org} and c.account_id=${account} and not c.hidden
 and (${source ?? null}::text is null or c.source=${source ?? null})
 and c.item->>'picture' is distinct from p.url
 and coalesce(nullif(c.item->>'authorId',''),(select nullif(e.person_id,e.external_id) from instagram_automation_event e
 where e.organization_id=c.organization_id and e.connection_key=${"zernio:" + account} and e.kind='comment'
 and e.post_id=c.post and e.external_id=c.comment_id and e.comment_deleted_at is null limit 1))=p.uid`;
}

const scans = new Map<string, { after?: string; due: number }>();
// Advance a page at a time in the background so old Direct threads are
// discoverable without delaying the inbox or making a request per author.
export async function syncCommentPictures(
  org: string,
  source: string,
  account: string,
  token: string,
) {
  const key = JSON.stringify([org, source, account]);
  const scan = scans.get(key);
  if (scan && scan.due > Date.now()) return;
  const [comment] =
    await getSql()`select 1 from inbox_comment where organization_id=${org} and source=${source} and account_id=${account} and not hidden limit 1`;
  if (!comment) return;
  const query = new URLSearchParams({
    accountId: account,
    platform: "instagram",
    limit: "100",
  });
  if (scan?.after) query.set("cursor", scan.after);
  const page = z
    .object({
      data: z.array(z.unknown()),
      pagination: z
        .object({
          hasMore: z.boolean().optional(),
          nextCursor: z.string().max(2500).nullish(),
          cursor: z.string().max(2500).nullish(),
        })
        .nullish(),
    })
    .parse(
      await zernioFetch("/inbox/conversations?" + query, {
        token,
        timeoutMs: 6000,
      }),
    );
  const rows = page.data.flatMap((row) => {
    const p = participant.safeParse(row);
    return p.success && p.data.accountId === account ? [p.data] : [];
  });
  await saveCommentPictures(org, account, rows, source);
  const cursor =
    page.pagination?.hasMore === false
      ? null
      : (page.pagination?.nextCursor ?? page.pagination?.cursor);
  if (scans.size >= 128) scans.delete(scans.keys().next().value!);
  scans.set(
    key,
    cursor && cursor !== scan?.after
      ? { after: cursor, due: 0 }
      : { due: Date.now() + 900000 },
  );
}
