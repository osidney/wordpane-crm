import type { Reply } from "@/lib/inbox-social";
import { getSql } from "@/lib/db";
import type { Network, Entry } from "@/lib/marketing-community";

// Recover verified deliveries recorded by the Instagram module before the
// unified inbox existed. This does not replay event handlers or automation.
export async function importInstagramHistory(
  org: string,
  source: string,
  n: Network,
) {
  if (n.platform !== "instagram") return;
  const sql = getSql();
  await sql`insert into inbox_comment (organization_id,source,account_id,post,comment_id,parent,item,created_at)
 select e.organization_id,${source},c.account_ref,e.post_id,e.external_id,coalesce(e.comment_parent_id,''),
 jsonb_strip_nulls(jsonb_build_object(
 'id',e.external_id,'authorId',nullif(e.person_id,e.external_id),'author',coalesce(nullif(e.person_name,''),nullif(e.person_username,''),'Perfil'),
 'text',e.text,'at',e.received_at,'picture',case when e.person_photo_url like 'https://%' then e.person_photo_url end,
 'blocked',e.comment_can_reply is false)),e.received_at
 from instagram_automation_event e join instagram_credentials c on c.organization_id=e.organization_id and e.connection_key='zernio:'||c.account_ref
 where e.organization_id=${org} and e.kind='comment' and c.account_ref=${n.id}
 and c.source='zernio' and c.status='connected' and e.comment_deleted_at is null
 and e.person_id is distinct from c.ig_user_id and (nullif(e.person_username,'') is null or lower(e.person_username) is distinct from lower(c.username))
 and nullif(btrim(e.text),'') is not null and nullif(e.post_id,'') is not null
 and not exists (select 1 from inbox_comment i where i.organization_id=e.organization_id and i.source=${source} and i.account_id=c.account_ref and i.post=e.post_id and i.comment_id=e.external_id)
 order by e.received_at desc limit 500 on conflict do nothing`;
}

export async function applyInstagramState<
  T extends { post: string; item: Entry; replies?: Reply[] },
>(org: string, n: Network, rows: T[]): Promise<T[]> {
  if (n.platform !== "instagram" || !rows.length) return rows;
  const sql = getSql();
  const status =
    await sql`select external_id,post_id,comment_deleted_at,comment_delete_started_at,public_reply_origin,public_replied_at,private_reply_text,direct_sent_at,comment_thread,public_reply_text,public_status,comment_can_reply from instagram_automation_event
 where organization_id=${org} and connection_key=${"zernio:" + n.id} and kind='comment' and external_id=any(${rows.map((r) => r.item.id)}::text[])`;
  const byId = new Map(status.map((s) => [s.external_id, s]));
  return rows.filter((row) => {
    const { post, item } = row;
    const s = byId.get(item.id);
    if (!s || s.post_id !== post) return true;
    if (s.comment_deleted_at) return false;
    const thread: Reply[] = [];
    if (Array.isArray(s.comment_thread))
      for (const [i, r] of s.comment_thread.entries()) {
        if (r?.owner !== true || typeof r.text !== "string" || !r.text.trim())
          continue;
        thread.push({
          id: r.id ? "network:" + r.id : "thread:" + i,
          mode: "public",
          body: r.text,
          state: "accepted",
          origin: "network",
          at: timestamp(r.at),
        });
      }
    const confirmed: Reply[] = [];
    if (s.public_status === "sent" && s.public_reply_text) {
      confirmed.push({
        id: "instagram:" + item.id,
        mode: "public",
        body: s.public_reply_text,
        at: timestamp(s.public_replied_at),
        origin: s.public_reply_origin ?? "network",
        state: "accepted",
      });
    }
    if (s.direct_sent_at && s.private_reply_text)
      confirmed.push({
        id: "direct:" + item.id,
        mode: "private",
        body: s.private_reply_text,
        at: timestamp(s.direct_sent_at),
        origin: "automation",
        state: "accepted",
      });
    row.replies = mergeReplies(
      confirmed,
      mergeReplies(row.replies ?? [], thread),
    );
    const latest = row.replies.filter((r) => r.mode === "public").at(-1);
    if (latest) item.reply = latest.body;
    if (
      s.comment_delete_started_at ||
      s.comment_can_reply === false ||
      ["sending", "uncertain", "sent"].includes(s.public_status)
    )
      item.blocked = true;
    return true;
  });
}

function timestamp(v: unknown) {
  const d =
    v instanceof Date ? v : typeof v === "string" ? new Date(v) : undefined;
  return d && Number.isFinite(d.valueOf()) ? d.toISOString() : "";
}

// Match a provider echo at most once. Preserve separate identical replies and
// notes, never infer an automated origin or a timestamp from the comment date.
export function mergeReplies(local: Reply[], external: Reply[]) {
  const merged = [...local];
  const consumed = new Set<number>();
  for (const incoming of external) {
    const idx = local.findIndex((prev, i) => {
      if (prev.id === incoming.id) return true;
      if (
        consumed.has(i) ||
        prev.mode === "note" ||
        prev.mode !== incoming.mode ||
        prev.state !== "accepted" ||
        incoming.state !== "accepted" ||
        prev.body.trim() !== incoming.body.trim()
      )
        return false;
      if (prev.id.startsWith("network:") && incoming.id.startsWith("network:"))
        return false;
      return (
        !prev.at ||
        !incoming.at ||
        Math.abs(Date.parse(prev.at) - Date.parse(incoming.at)) <= 120000
      );
    });
    if (idx < 0) {
      merged.push(incoming);
      continue;
    }
    consumed.add(idx);
    const existing = local[idx]!;
    if (!existing.at && incoming.at)
      merged[idx] = { ...existing, at: incoming.at };
  }
  return merged.sort(
    (a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0),
  );
}
