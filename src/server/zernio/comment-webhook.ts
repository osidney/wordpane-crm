import { z } from "zod";
import { createHash } from "node:crypto";
import { commentNetworks } from "@/lib/marketing-community";
import { getSql } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { extraInboxEnabled } from "./module";
import type { ZernioEvent } from "./index";

const id = z
  .string()
  .trim()
  .min(1)
  .max(420)
  .refine((v) => v !== "." && v !== ".." && !v.includes("/"));
const name = z.string().trim().max(250).nullish().catch(null);
const url = z
  .url({ protocol: /^https$/ })
  .max(3000)
  .nullish()
  .catch(null);
const schema = z.object({
  event: z.literal("comment.received"),
  test: z.literal(false).optional(),
  truncated: z.literal(false).optional(),
  account: z.object({
    id: id.optional(),
    accountId: id.optional(),
    platform: id,
    username: name,
    profileId: name,
  }),
  comment: z.object({
    id,
    platformPostId: id,
    platform: id.optional(),
    text: z.string().max(10000),
    createdAt: z.iso.datetime({ offset: true }),
    parentCommentId: id.nullish(),
    isLive: z.boolean().optional(),
    author: z.object({
      id: z.string().max(420),
      username: name,
      name,
      picture: url,
      isOwnAccount: z.boolean().nullish(),
    }),
  }),
  post: z
    .object({
      platformPostId: id.optional(),
      content: z.string().nullish(),
      permalink: url,
    })
    .nullish(),
});

export function socialComment(payload: unknown) {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return;
  const { account, comment, post } = parsed.data;
  const ref = account.id ?? account.accountId;
  const platform =
    account.platform === "messenger" ? "facebook" : account.platform;
  if (
    !ref ||
    (account.accountId && account.accountId !== ref) ||
    !commentNetworks.includes(platform) ||
    (comment.platform && comment.platform !== platform) ||
    (post?.platformPostId && post.platformPostId !== comment.platformPostId)
  )
    return;
  const { author } = comment;
  if (
    author.isOwnAccount ||
    (author.username &&
      account.username &&
      author.username.replace(/^@/, "").toLowerCase() ===
        account.username.replace(/^@/, "").toLowerCase())
  )
    return;
  return {
    network: {
      id: ref,
      label: account.username || platform,
      platform,
      profile: account.profileId || "",
    },
    post: comment.platformPostId,
    parent: comment.parentCommentId ?? "",
    caption: post?.content?.slice(0, 140),
    item: {
      id: comment.id,
      authorId: author.id,
      text: comment.text || "Comentário com anexo",
      at: comment.createdAt,
      author: author.name || author.username || "Perfil",
      picture: author.picture ?? undefined,
      url: post?.permalink ?? undefined,
      blocked: !!comment.isLive,
    },
  };
}

export async function socialCommentsEnabled(org: string) {
  return (
    (await extraInboxEnabled(org)) &&
    !!(
      await getSql()`select 1 from settings_module where organization_id=${org} and module='marketing'`
    )[0]
  );
}

// Never subscribe an agency's unrelated accounts simply because its API key sees them.
export async function linkedCommentAccounts(org: string) {
  const rows =
    await getSql()`select account_id, platform,token_cipher,token_iv,token_tag from zernio_inbox_account where organization_id=${org}`;
  return rows
    .filter((r) => commentNetworks.includes(r.platform))
    .map((r) => ({
      id: r.account_id as string,
      platform: r.platform as string,
      token: decryptSecret({
        cipher: r.token_cipher,
        iv: r.token_iv,
        tag: r.token_tag,
      }),
    }));
}

export async function extraCommentConnection(evt: ZernioEvent) {
  if (evt.event !== "comment.received") return;
  // Authenticate the account even for echoes; discard own content only on ingestion.
  const parsed = schema.shape.account.safeParse(evt.account);
  if (!parsed.success) return;
  const { platform, accountId } = parsed.data;
  const id = parsed.data.id ?? accountId;
  if (!id || (accountId && accountId !== id) || !commentNetworks.includes(platform)) return;
  const rows =
    await getSql()`select organization_id from zernio_inbox_account where account_id=${id} and platform=${platform} limit 2`;
  if (rows.length !== 1) return;
  const org = String(rows[0]!.organization_id);
  if (!(await socialCommentsEnabled(org))) return;
  const match = (await linkedCommentAccounts(org)).find(
    (r) => r.id === id && r.platform === platform,
  );
  if (match) return { organizationId: org, token: match.token };
}

export async function ingestSocialComment(
  payload: unknown,
  org: string,
  token: string,
) {
  const comment = socialComment(payload);
  if (!comment || !(await socialCommentsEnabled(org))) return;
  const source = createHash("sha256")
    .update(org)
    .update("\0")
    .update(token)
    .digest("hex");
  const { ingestComment } = await import("@/server/marketing/comment-sync");
  await ingestComment(
    org,
    source,
    comment.network,
    comment.post,
    comment.item,
    comment.caption,
    comment.parent,
  );
}
