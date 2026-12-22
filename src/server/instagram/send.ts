import { instagramInteractive } from "./interactive";
import type { InstagramButtons } from "@/lib/instagram-automations";
import { getEnv } from "@/lib/env";
import { zernioFetch } from "@/server/zernio";
import { MetaApiError } from "@/lib/meta/client";
import type { InstagramCredentials } from "@/server/instagram/credentials";

/**
 * 014 — Frontera de salida del canal de Instagram (Constitución II: todo
 * request a una plataforma pasa por un único módulo).
 *
 * Dos transportes, misma firma: Zernio (API unificada) y Meta directo
 * (graph.instagram.com). Ambos devuelven el id del mensaje en la plataforma.
 */

const ZERNIO_BASE = process.env.ZERNIO_BASE_URL ?? "https://zernio.com/api/v1";
const IG_GRAPH_BASE =
  process.env.IG_GRAPH_BASE_URL ?? "https://graph.instagram.com";
const IG_GRAPH_VERSION = process.env.META_GRAPH_API_VERSION ?? "v25.0";

/** Instagram corta el texto en 1000 BYTES (no caracteres): con acentos y
 * emojis el margen real es menor de lo que aparenta. */
export const IG_TEXT_MAX_BYTES = 1000;

export function fitsInstagramText(text: string): boolean {
  return Buffer.byteLength(text, "utf8") <= IG_TEXT_MAX_BYTES;
}

export type InstagramAttachment = { type: "image" | "audio" | "video" | "file"; url: string };
export type InstagramSendResult = { platformMessageId: string };

/**
 * Envía texto por el transporte que corresponda.
 *
 * `recipient` es el IGSID (sin el prefijo `ig:`); `threadRef` es el
 * conversationId opaco de Zernio, que solo hace falta en ese transporte.
 */
export async function sendInstagramText(input: {
  credentials: InstagramCredentials;
  recipient: string;
  threadRef: string | null;
  text: string;
  /** Fuera de la ventana de 24 h Instagram solo admite HUMAN_AGENT. */
  buttons?: InstagramButtons;
  attachment?: InstagramAttachment;
  humanAgentTag?: boolean;
}): Promise<InstagramSendResult> {
  return input.credentials.source === "zernio"
    ? sendViaZernio(input)
    : sendViaMeta(input);
}

async function sendViaZernio(input: {
  credentials: InstagramCredentials;
  recipient: string;
  threadRef: string | null;
  text: string;
  buttons?: InstagramButtons;
  attachment?: InstagramAttachment;
  humanAgentTag?: boolean;
}): Promise<InstagramSendResult> {
  const { credentials, threadRef } = input;
  if (!threadRef) {
    throw new MetaApiError(
      "A conversa não tem referência de tópico no Zernio",
      { status: 400 }
    );
  }
  const body: Record<string, unknown> = {
    accountId: credentials.accountRef,
    ...(input.attachment ? {attachmentUrl:input.attachment.url,attachmentType:input.attachment.type} :
      {message:input.text,...instagramInteractive(input.text, input.buttons).zernio}),
  };
  if (input.humanAgentTag) {
    body.messagingType = "MESSAGE_TAG";
    body.messageTag = "HUMAN_AGENT";
  }

  const res = await fetchJson(
    `${ZERNIO_BASE}/inbox/conversations/${encodeURIComponent(threadRef)}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );

  const id =
    (res as { message?: { id?: string }; id?: string }).message?.id ??
    (res as { id?: string }).id ??
    `zernio_${Date.now()}`;
  return { platformMessageId: String(id) };
}

async function sendViaMeta(input: {
  credentials: InstagramCredentials;
  recipient: string;
  text: string;
  buttons?: InstagramButtons;
  attachment?: InstagramAttachment;
  humanAgentTag?: boolean;
}): Promise<InstagramSendResult> {
  const { credentials } = input;
  const body: Record<string, unknown> = {
    recipient: { id: input.recipient },
    message: input.attachment ? {attachment:{type:input.attachment.type,payload:{url:input.attachment.url}}}
      : instagramInteractive(input.text, input.buttons).meta,
  };
  if (input.humanAgentTag) {
    body.messaging_type = "MESSAGE_TAG";
    body.tag = "HUMAN_AGENT";
  }

  // El host es graph.instagram.com, NO graph.facebook.com: es el error mas
  // comun de esta integracion y devuelve un fallo de permisos que despista.
  const res = await fetchJson(
    `${IG_GRAPH_BASE}/${IG_GRAPH_VERSION}/${credentials.igUserId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );

  const id = (res as { message_id?: string }).message_id ?? `ig_${Date.now()}`;
  return { platformMessageId: String(id) };
}

/**
 * Traduce los fallos de ambas plataformas al MetaApiError que el resto del
 * CRM ya sabe interpretar (incluido `isAuthError`, que distingue token muerto
 * de hipo transitorio y costó un incidente aprender).
 */
async function fetchJson(
  url: string,
  init: RequestInit
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (cause) {
    throw new MetaApiError("Não foi possível contactar a API do Instagram", {
      status: 0,
      details: cause,
    });
  }

  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // respuesta no-JSON: se conserva el texto crudo
  }

  if (!res.ok) {
    const err = json as
      | { error?: { message?: string; code?: number } | string }
      | null;
    const message =
      typeof err?.error === "string"
        ? err.error
        : err?.error?.message ?? `HTTP ${res.status}`;
    const code = typeof err?.error === "object" ? err.error?.code ?? null : null;
    throw new MetaApiError(message, {
      status: res.status,
      code,
      details: json ?? text,
    });
  }
  return json;
}

export function instagramGraphRequest(credentials: InstagramCredentials, path: string, body?: object, method = body ? "POST" : "GET") {
  return fetchJson(`${IG_GRAPH_BASE}/${IG_GRAPH_VERSION}${path}`, {
    method,
    headers: { Authorization: `Bearer ${credentials.token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
}

export async function replyToInstagramComment(input: {
  credentials: InstagramCredentials; postId: string; commentId: string; text: string; private: boolean; buttons?: InstagramButtons;
}) {
  const { credentials, postId, commentId, text } = input;
  if (credentials.source === "meta") {
    return input.private
      ? instagramGraphRequest(credentials, `/${encodeURIComponent(credentials.igUserId)}/messages`, {
          recipient: { comment_id: commentId }, message: instagramInteractive(text, input.buttons).meta,
        })
      : instagramGraphRequest(credentials, `/${encodeURIComponent(commentId)}/replies`, { message: text });
  }
  const path = `/inbox/comments/${encodeURIComponent(postId)}`;
  return zernioFetch(input.private ? path + `/${encodeURIComponent(commentId)}/private-reply` : path, {
    token: credentials.token, method: "POST", timeoutMs: 10_000,
    body: { accountId: credentials.accountRef, message: text, ...(input.private ? instagramInteractive(text, input.buttons).zernio : { commentId }) },
  });
}

export type InstagramPostOption = { publishedAt?: string; id: string; caption: string; url: string | null; thumbnail: string | null; video: string | null; kind: "post" | "reel" | "story" };

export function instagramAssetUrl(value: unknown, permalink = false) {
  if (typeof value !== "string" || value.length > 3000) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (permalink && !["www.instagram.com", "instagram.com"].includes(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

type ProviderPage = { data?: unknown; posts?: unknown; comments?: unknown; stories?: unknown; post?: unknown; paging?: { next?: unknown; cursors?: { after?: unknown } }; pagination?: { hasMore?: boolean; nextCursor?: unknown; cursor?: unknown } };

export function instagramPageCursor(response: ProviderPage) {
  const next = response.paging?.next ? response.paging.cursors?.after
    : response.pagination?.hasMore !== false ? (response.pagination?.nextCursor ?? response.pagination?.cursor) : null;
  return typeof next === "string" && next.length <= 2500 ? next : null;
}

export function normalizeInstagramMedia(response: ProviderPage, stories: boolean): InstagramPostOption[] {
  const entries = response.posts ?? response.stories ?? response.data;
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((row: Record<string, unknown> | null) => {
    if (!row) return [];
    const id = row.platformPostId ?? row.id;
    if (typeof id !== "string" || !/^\d{1,40}$/.test(id)) return [];
    const description = row.caption ?? row.content ?? row.text ?? row.message;
    const mediaType = String(row.media_type ?? row.mediaType ?? row.type ?? "").toUpperCase();
    const product = String(row.media_product_type ?? row.mediaProductType ?? row.productType ?? row.postType ?? mediaType).toUpperCase();
    const firstMedia = Array.isArray(row.mediaItems) ? row.mediaItems[0] : undefined;
    const media = row.media_url ?? row.mediaUrl ?? row.videoUrl ?? firstMedia?.url;
    const url = instagramAssetUrl(row.permalink ?? row.platformPostUrl ?? row.url, true);
    const reel = ["REEL", "REELS"].includes(product) || !!url && /\/reels?\//.test(new URL(url).pathname);
    const video = mediaType === "VIDEO" || reel || firstMedia?.type === "video";
    const date = row.timestamp ?? row.createdTime ?? row.publishedAt ?? row.createdAt;
    return [{
      ...(typeof date === "string" && Number.isFinite(Date.parse(date)) ? { publishedAt: new Date(date).toISOString() } : {}),
      id, caption: typeof description === "string" ? description.slice(0, 5000) : "",
      url,
      thumbnail: instagramAssetUrl(row.thumbnail_url ?? row.thumbnailUrl ?? row.picture ?? firstMedia?.thumbnailUrl ?? (video ? null : media)),
      video: video ? instagramAssetUrl(media) : null,
      kind: stories ? "story" : reel ? "reel" : "post",
    }];
  });
}

export async function listInstagramMedia(credentials: InstagramCredentials, stories = false, cursor?: string) {
  const qs = new URLSearchParams({ limit: "20" });
  if (cursor) qs.set(credentials.source === "meta" ? "after" : "cursor", cursor);
  if (credentials.source === "meta") {
    qs.set("fields", stories ? "id,media_type,media_url,thumbnail_url,permalink,timestamp"
      : "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp");
  }
  const response = (credentials.source === "meta"
    ? await instagramGraphRequest(credentials, `/${encodeURIComponent(credentials.igUserId)}/${stories ? "stories" : "media"}?${qs}`)
    : await zernioFetch(`/accounts/${encodeURIComponent(credentials.accountRef ?? "")}/${stories ? "instagram/stories" : "posts?" + qs}`,
      { token: credentials.token, timeoutMs: 8_000 })) as ProviderPage | null;
  return { posts: normalizeInstagramMedia(response ?? {}, stories), next: instagramPageCursor(response ?? {}) };
}

export async function getInstagramPublicationPreview(credentials: InstagramCredentials, id: string) {
  const post = credentials.source === "meta"
    ? await instagramGraphRequest(credentials, `/${id}?fields=id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp`)
    : (await readInstagramPostComments(credentials, id, undefined, 1)).post;
  return normalizeInstagramMedia({ data: post ? [post] : [] }, false)[0] ?? null;
}

export async function listInstagramPosts(credentials: InstagramCredentials) {
  return (await listInstagramMedia(credentials)).posts;
}

function isMissingInstagramObject(error: unknown) {
  if (!(error instanceof MetaApiError) || ![400, 404].includes(error.status)) return false;
  const details = error.details as {
    error?: { code?: number; error_subcode?: number };
    platformError?: { code?: number; error_subcode?: number };
  } | null;
  const graph = details?.platformError ?? details?.error;
  return (graph?.code ?? error.code) === 100 && graph?.error_subcode === 33;
}

async function commentNoLongerAvailable(credentials: InstagramCredentials, postId: string, id: string) {
  const scoped = new URLSearchParams({ accountId: credentials.accountRef ?? "", commentId: id, limit: "1" });
  try {
    if (credentials.source === "meta") await instagramGraphRequest(credentials, `/${encodeURIComponent(id)}?fields=id`);
    else await zernioFetch(`/inbox/comments/${encodeURIComponent(postId)}?${scoped}`, { token: credentials.token, timeoutMs: 5_000 });
    return false;
  } catch (error) {
    if (!isMissingInstagramObject(error)) return false;
  }

  // Code 100/33 can also mean missing access. Only reconcile when the same
  // account can read the publication and the complete list excludes this ID.
  let cursor: string | undefined;
  for (let page = 0; page < 3; page++) {
    const result = await readInstagramPostComments(credentials, postId, cursor, 50);
    if (!Array.isArray(result.comments) || (credentials.source === "zernio" && !result.post)) return false;
    for (const row of result.comments as Array<{
      id?: string;
      repliesHasMore?: boolean;
      replies?: Array<{ id?: string }> | { data?: Array<{ id?: string }>; paging?: { next?: unknown } };
    } | null>) {
      if (!row?.id || row.id === id || row.repliesHasMore) return false;
      const replies = Array.isArray(row.replies) ? row.replies : row.replies?.data;
      if ((!Array.isArray(row.replies) && row.replies?.paging?.next)
        || replies?.some(reply => !reply?.id || reply.id === id)) return false;
    }
    if (!result.hasMore) return true;
    if (!result.next || result.next === cursor) return false;
    cursor = result.next;
  }
  return false;
}

export async function deleteInstagramComment(credentials: InstagramCredentials, postId: string, id: string, receivedAt?: Date | string) {
  const qs = new URLSearchParams({ accountId: credentials.accountRef ?? "", commentId: id });
  try {
    const result = (credentials.source === "meta"
      ? await instagramGraphRequest(credentials, `/${encodeURIComponent(id)}`, undefined, "DELETE")
      : await zernioFetch(`/inbox/comments/${encodeURIComponent(postId)}?${qs}`, {
        method: "DELETE", token: credentials.token, timeoutMs: 10_000,
      })) as { success?: boolean } | null;
    if (result?.success === true) return "deleted" as const;
  } catch (error) {
    if (!(error instanceof MetaApiError) || ![400, 404].includes(error.status) || error.isAuthError) throw error;
    const details = error.details as { platformError?: { message?: unknown } } | null;
    // Graph's "unsupported request" also covers missing permissions. Only an
    // explicit statement about a deleted comment is conclusive.
    const upstream = details?.platformError?.message;
    if ([error.message, upstream].some(message => typeof message === "string"
      && /\b(?:comment(?: (?:has|was|is))? (?:been )?already (?:been )?(?:deleted|removed)|comentário já (?:foi )?(?:excluído|removido))\b/i.test(message))) return "unavailable" as const;
    // Zernio can return a listing cached for up to ten minutes.
    const olderThanCache = receivedAt && Date.now() - new Date(receivedAt).getTime() > 10 * 60_000;
    if (isMissingInstagramObject(error) && (credentials.source === "meta" || olderThanCache)
      && await commentNoLongerAvailable(credentials, postId, id).catch(() => false)) return "unavailable" as const;
    throw error;
  }
  throw new MetaApiError("O provedor não confirmou a exclusão do comentário.", { status: 502 });
}

export async function readInstagramPostComments(credentials: InstagramCredentials, id: string, cursor?: string, limit = 30) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set(credentials.source === "meta" ? "after" : "cursor", cursor);
  if (credentials.source === "meta") qs.set("fields", "id,text,timestamp,from,replies.limit(25){id,text,from,timestamp}");
  else qs.set("accountId", credentials.accountRef ?? "");
  const response = (credentials.source === "meta"
    ? await instagramGraphRequest(credentials, `/${encodeURIComponent(id)}/comments?${qs}`)
    : await zernioFetch(`/inbox/comments/${encodeURIComponent(id)}?${qs}`, { token: credentials.token, timeoutMs: 8000 })) as ProviderPage | null;
  const next = instagramPageCursor(response ?? {});
  const hasMore = Boolean(response?.paging?.next || response?.pagination?.hasMore || next);
  return { comments: response?.comments ?? response?.data, post: response?.post, next, hasMore };
}

export async function subscribeInstagramComments(credentials: InstagramCredentials) {
  const path = `/${encodeURIComponent(credentials.igUserId)}/subscribed_apps`;
  const subscriptions = await instagramGraphRequest(credentials, path) as { data?: { id: string; subscribed_fields?: string[] }[] } | null;
  const appId = getEnv().META_APP_ID;
  const existing = (appId ? subscriptions?.data?.find(item => item.id === appId) : subscriptions?.data?.[0])?.subscribed_fields ?? [];
  if (existing.includes("comments") && existing.includes("messages")) return;
  const subscribed = Array.from(new Set([...existing, "comments", "messages", "messaging_postbacks"]));
  await instagramGraphRequest(credentials, path, { subscribed_fields: subscribed.join(",") });
}
