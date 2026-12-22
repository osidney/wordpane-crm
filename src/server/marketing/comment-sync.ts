import type { Reply } from "@/lib/inbox-social";
import { z } from "zod";
import { getSql } from "@/lib/db";
import type { Entry, Network } from "@/lib/marketing-community";
import { call } from "./community-api";

const segment = z
  .string()
  .min(1)
  .max(420)
  .refine((v) => v !== "." && v !== ".." && !/[\/\\\x00]/.test(v));
const link = z
  .url({ protocol: /^https$/ })
  .max(2000)
  .optional()
  .catch(undefined);
const raw = z.object({
  id: segment,
  from: z
    .object({
      id: z.string().trim().min(1).max(420).optional().catch(undefined),
      name: z.string().nullish(),
      username: z.string().nullish(),
      isOwner: z.boolean().optional(),
      picture: link, profilePictureUrl:link, profile_pic:link, profilePicture:link,
    })
    .nullish(),
  message: z.string().nullish(),
  createdTime: z.string().nullish(),
  url: link,
  canReply: z.boolean().optional(),
  isHidden: z.boolean().optional(),
  parentId: segment.nullish(),
  replyCount: z.number().optional(),
  repliesHasMore: z.boolean().optional(),
  replies: z.array(z.unknown()).nullish(),
  attachment: z.unknown().optional(),
});
const pagination = z.object({
  cursor: z.string().nullish(),
  nextCursor: z.string().nullish(),
  hasMore: z.boolean().optional(),
});
const postList = z.array(
  z.object({
    accountId: z.string(),
    id: segment,
    content: z.string().nullish(),
    commentCount: z.coerce.number().int().nonnegative().nullish(),
  }),
);

function scope(org: string, source: string, n: Network) {
  const sql = getSql();
  return sql`organization_id=${org} and source=${source} and account_id=${n.id}`;
}
export async function ingestComment(
  org: string,
  source: string,
  n: Network,
  post: string,
  item: Entry,
  caption?: string,
  parent = "",
) {
  if (item.own || !item.text.trim()) return false;
  segment.parse(post);
  segment.parse(item.id);
  const sql = getSql();
  const data = JSON.stringify(item);
  const created = Number.isFinite(Date.parse(item.at))
    ? new Date(item.at).toISOString()
    : new Date().toISOString();
  const added =
    await sql`insert into inbox_comment as c (organization_id,source,account_id,post,comment_id,parent,item,caption,created_at)
 values (${org},${source},${n.id},${post},${item.id},${parent},${data}::text::jsonb,${caption?.slice(0, 180) ?? null},${created})
 on conflict do nothing returning comment_id`;
  if (added.length) return true;
  await sql`update inbox_comment set item=jsonb_strip_nulls(jsonb_build_object('authorId',item->'authorId','picture',case when item->>'authorId' is null or ${item.authorId??null}::text is null or item->>'authorId'=${item.authorId??null} then item->'picture' end))||${data}::text::jsonb,caption=coalesce(${caption?.slice(0, 180) ?? null},caption),parent=coalesce(nullif(${parent},''),parent),observed_at=now()
 where ${scope(org, source, n)} and post=${post} and comment_id=${item.id} and not hidden`;
  return false;
}

async function page(
  token: string,
  n: Network,
  post: string,
  parent: string,
  cursor: string,
) {
  const d = await call(
    token,
    "/inbox/comments" +
      (post ? "/" + encodeURIComponent(segment.parse(post)) : ""),
    {
      accountId: n.id,
      limit: "50",
      ...(cursor ? { cursor } : {}),
      ...(parent ? { commentId: segment.parse(parent) } : {}),
    },
  );
  const meta = z
    .object({ accountId: z.string().optional(), postId: z.string().optional() })
    .parse(d.meta ?? {});
  if (
    (meta.accountId && meta.accountId !== n.id) ||
    (post && meta.postId && meta.postId !== post)
  )
    throw Error();
  const p = pagination.parse(d.pagination ?? {});
  const next =
    p.hasMore === false
      ? ""
      : ((post ? (p.cursor ?? p.nextCursor) : p.nextCursor) ?? "");
  if ((p.hasMore && !next) || (cursor && cursor === next)) throw Error();
  return { d, next };
}
function entries(d: Record<string, unknown>, parent: string, n: Network) {
  const results: { item: Entry; parent: string; hidden: boolean }[] = [];
  const more: string[] = [];
  const unpack = (v: unknown, root: string, hidden = false) => {
    const i = raw.parse(v);
    hidden = hidden || !!i.isHidden;
    results.push({
      item: {
        id: i.id,
        authorId: i.from?.id,
        author: i.from?.name || i.from?.username || "Perfil",
        own: !!i.from?.isOwner,
        blocked: i.canReply === false || !!i.from?.isOwner,
        picture: i.from?.picture ?? i.from?.profilePictureUrl ?? i.from?.profile_pic ?? i.from?.profilePicture,
        text: i.message || (i.attachment ? "Comentário com anexo" : ""),
        at: i.createdTime || "",
        url: i.url,
      },
      hidden,
      parent: root || i.parentId || "",
    });
    if (root) return;
    for (const reply of i.replies ?? []) unpack(reply, i.id, hidden);
    if (
      !hidden &&
      ["instagram", "facebook", "tiktok"].includes(n.platform) &&
      (i.repliesHasMore ||
        (n.platform === "tiktok" &&
          (i.replyCount ?? 0) > (i.replies?.length ?? 0)))
    )
      more.push(i.id);
  };
  for (const c of z.array(z.unknown()).parse(d.comments)) unpack(c, parent);
  return { results, more };
}

type Scan = {
  post: string;
  parent: string;
  page_cursor: string;
  caption: string | null;
  received: number;
  expected: number;
};
export async function syncComments(
  org: string,
  source: string,
  token: string,
  n: Network,
) {
  if (!token || process.env.WORDPANE_LOCAL_SIMULATOR === "1") return;
  const sql = getSql(),
    where = scope(org, source, n);
  await sql`insert into inbox_comment_scan(organization_id,source,account_id) values(${org},${source},${n.id}) on conflict do nothing`;
  // Zernio caches both endpoints for up to ten minutes. Resume long scans via opaque cursors.
  for (let budget = 10; budget > 0; budget--) {
    const [job] = await sql<
      Scan[]
    >`update inbox_comment_scan set due=now()+interval '2 min'
 where ctid=(select ctid from inbox_comment_scan where ${where} and due<=now() order by due,post,parent limit 1 for update skip locked) and ${where} returning *`;
    if (!job) break;
    const { post, parent, caption, page_cursor: cursor } = job;
    const task = sql`${where} and post=${post} and parent=${parent}`;
    try {
      const { d, next } = await page(token, n, post, parent, cursor);
      let received = cursor ? job.received : 0;
      if (!post) {
        for (const p of postList.parse(d.data)) {
          if (p.accountId !== n.id) continue;
          if (p.commentCount === 0) {
            await sql`update inbox_comment_scan set expected=0 where ${where} and post=${p.id} and parent=''`;
            continue;
          }
          await sql`insert into inbox_comment_scan as s (organization_id,source,account_id,post,caption,expected) values(${org},${source},${n.id},${p.id},${p.content?.slice(0, 140) ?? null},${p.commentCount ?? 0})
 on conflict(organization_id,source,account_id,post,parent) do update set caption=excluded.caption,expected=excluded.expected,due=case when excluded.expected<>s.expected then least(s.due,now()) else s.due end`;
        }
      } else {
        const { results, more } = entries(d, parent, n);
        for (const r of results) {
          if (r.hidden || r.item.own) {
            const answer =
              !r.hidden && r.item.own && r.parent && r.item.text.trim()
                ? {
                    id: "network:" + r.item.id,
                    body: r.item.text,
                    at: Number.isFinite(Date.parse(r.item.at)) ? r.item.at : "",
                    origin: "network",
                    mode: "public",
                    state: "accepted",
                  }
                : null;
            await sql`insert into inbox_comment(organization_id,source,account_id,post,comment_id,parent,item,hidden,owner_reply)
 values (${org},${source},${n.id},${post},${r.item.id},${r.parent},'{}',true,${answer ? JSON.stringify(answer) : null}::text::jsonb)
 on conflict(organization_id,source,account_id,post,comment_id) do update set hidden=true,item='{}',caption=null,parent=excluded.parent,owner_reply=excluded.owner_reply`;
            if (r.hidden)
              await sql`update inbox_comment set hidden=true,item='{}',caption=null,owner_reply=null where ${where} and post=${post} and parent=${r.item.id}`;
            if (r.hidden)
              await sql`delete from inbox_comment_scan where ${where} and post=${post} and parent=${r.item.id}`;
          } else
            await ingestComment(
              org,
              source,
              n,
              post,
              r.item,
              caption ?? undefined,
              r.parent,
            );
          if (!r.parent || n.platform !== "facebook") received++;
        }
        for (const id of more)
          await sql`insert into inbox_comment_scan (organization_id,source,account_id,post,parent,caption) values(${org},${source},${n.id},${post},${id},${caption}) on conflict do nothing`;
      }
      if (parent && !next) {
        await sql`delete from inbox_comment_scan where ${task}`;
        continue;
      }
      const delay = next ? 0 : !post || received < job.expected ? 610 : 3600;
      await sql`update inbox_comment_scan set failures=0,received=${received},page_cursor=${next},due=now()+${delay}::int * interval '1 second' where ${task}`;
    } catch {
      await sql`update inbox_comment_scan set failures=failures+1,due=now()+interval '10 minutes' * least(failures+1,6),page_cursor=case when failures>=2 then '' else page_cursor end where ${task}`;
      throw Error("Não foi possível concluir a sincronização de comentários.");
    }
  }
}

export async function readComments(org: string, source: string, n: Network) {
  const sql = getSql(),
    where = scope(org, source, n);
  const rows = await sql<
    { item: Entry; post: string; caption?: string; replies?: Reply[] }[]
  >`select case when ${n.platform==="instagram"} then item || coalesce((
 select jsonb_build_object('picture',p.url) from instagram_profile_photo p
 where p.organization_id=c.organization_id and p.account_id=c.account_id and p.participant_id=c.item->>'authorId'
 and p.refreshed_at>now()-interval '6 hours'),'{}'::jsonb) else item end as item,post,caption,coalesce((select jsonb_agg(r.owner_reply order by r.owner_reply->>'at',r.comment_id)
 from inbox_comment r where r.organization_id=c.organization_id and r.source=c.source and r.account_id=c.account_id and r.post=c.post and r.parent=c.comment_id and r.owner_reply is not null),'[]') as replies
 from inbox_comment c where ${where} and not hidden order by created_at desc,comment_id limit 501`;
  for (const { item, replies } of rows) {
    const latest = replies?.at(-1);
    if (latest) {
      item.reply = latest.body;
      item.blocked = true;
    }
  }
  const [state] =
    await sql`select bool_or(failures>0 or page_cursor<>'' or (post<>'' and due<=now())) as partial, count(*) as scans,count(*) filter(where expected>received and page_cursor='' and expected>(select count(*) from inbox_comment c where c.organization_id=s.organization_id and c.source=s.source and c.account_id=s.account_id and c.post=s.post and not c.hidden))::int as pending from inbox_comment_scan s where ${where}`;
  return {
    rows: rows.slice(0, 500),
    pending: Number(state?.pending ?? 0),
    incomplete: !Number(state?.scans) || !!state?.partial || rows.length > 500,
  };
}

export async function findComment(
  org: string,
  source: string,
  token: string,
  n: Network,
  post: string,
  id: string,
): Promise<Entry | undefined> {
  const sql = getSql();
  const [row] =
    await sql`select parent from inbox_comment where ${scope(org, source, n)} and post=${post} and comment_id=${id}`;
  const parent = ["facebook", "instagram", "tiktok"].includes(n.platform)
    ? row?.parent || ""
    : "";
  let cursor = "";
  for (let i = 0; i < 20; i++) {
    const { d, next } = await page(token, n, post, parent, cursor);
    const hit = entries(d, parent, n).results.find((r) => r.item.id === id);
    if (hit) return hit.hidden || hit.item.own ? undefined : hit.item;
    if (!next) return;
    cursor = next;
  }
}
