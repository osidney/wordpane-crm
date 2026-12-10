import { z } from "zod";

const id = z.string().min(1).max(160);
const name = z.string().trim().max(160).nullish().catch(null);
const text = z.string().max(5000);
const picture = z.string().trim().max(3000).nullish().catch(null).transform(value => {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port ? url.href : null;
  } catch {
    return null;
  }
});
const zernioComment = z.object({
  event: z.literal("comment.received"),
  account: z.object({ platform: z.literal("instagram") }),
  comment: z.object({
    id,
    platformPostId: id,
    text,
    createdAt: z.string().datetime({ offset: true }),
    isLive: z.boolean().optional(),
    isReply: z.boolean().optional(),
    ad: z.unknown().optional(),
    author: z.object({ id, username: name, name, picture, isOwnAccount: z.boolean().nullish() }),
  }),
});
const metaComment = z.object({
  field: z.literal("comments"),
  value: z.object({
    id,
    media: z.object({ id, media_product_type: z.string().optional() }),
    from: z.object({ id, username: name, name, self_ig_scoped_id: id.optional() }),
    text,
    parent_id: id.nullish(),
  }),
});

export type InstagramComment = { id: string; postId: string; personId: string; name: string | null; fullName?: string | null; username?: string | null; photoUrl?: string | null; text: string; at: Date; eligible: boolean };

export function parseZernioInstagramComment(payload: unknown, accountUserId: string): InstagramComment | null {
  const parsed = zernioComment.safeParse(payload);
  if (!parsed.success) return null;
  const comment = parsed.data.comment;
  if (comment.author.isOwnAccount || comment.author.id === accountUserId) return null;
  return { id: comment.id, postId: comment.platformPostId, personId: comment.author.id,
    name: comment.author.name || comment.author.username || null, fullName: comment.author.name ?? null,
    username: comment.author.username ?? null, photoUrl: comment.author.picture, text: comment.text, at: new Date(comment.createdAt),
    eligible: !comment.isLive && !comment.isReply && !comment.ad };
}

export function parseMetaInstagramComment(change: unknown, accountUserId: string, timestamp?: number): InstagramComment | null {
  const parsed = metaComment.safeParse(change);
  if (!parsed.success) return null;
  const comment = parsed.data.value;
  if (comment.from.id === accountUserId || comment.from.self_ig_scoped_id === comment.from.id) return null;
  const at = typeof timestamp === "number" && Number.isFinite(timestamp) ? new Date(timestamp < 1e12 ? timestamp * 1000 : timestamp) : null;
  return { id: comment.id, postId: comment.media.id, personId: comment.from.id,
    name: comment.from.name || comment.from.username || null, fullName: comment.from.name ?? null,
    username: comment.from.username ?? null, text: comment.text,
    at: at && Number.isFinite(at.getTime()) ? at : new Date(),
    eligible: Boolean(at && Number.isFinite(at.getTime()) && !comment.parent_id && !["AD", "STORY"].includes(comment.media.media_product_type ?? "")) };
}
