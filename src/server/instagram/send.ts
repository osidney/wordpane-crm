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
    message: input.text,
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
  humanAgentTag?: boolean;
}): Promise<InstagramSendResult> {
  const { credentials } = input;
  const body: Record<string, unknown> = {
    recipient: { id: input.recipient },
    message: { text: input.text },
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

function graphRequest(credentials: InstagramCredentials, path: string, body?: object) {
  return fetchJson(`${IG_GRAPH_BASE}/${IG_GRAPH_VERSION}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${credentials.token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
}

export async function replyToInstagramComment(input: {
  credentials: InstagramCredentials; postId: string; commentId: string; text: string; private: boolean;
}) {
  const { credentials, postId, commentId, text } = input;
  if (credentials.source === "meta") {
    return input.private
      ? graphRequest(credentials, `/${encodeURIComponent(credentials.igUserId)}/messages`, {
          recipient: { comment_id: commentId }, message: { text },
        })
      : graphRequest(credentials, `/${encodeURIComponent(commentId)}/replies`, { message: text });
  }
  const path = `/inbox/comments/${encodeURIComponent(postId)}`;
  return zernioFetch(input.private ? path + `/${encodeURIComponent(commentId)}/private-reply` : path, {
    token: credentials.token, method: "POST", timeoutMs: 10_000,
    body: { accountId: credentials.accountRef, message: text, ...(input.private ? {} : { commentId }) },
  });
}

export type InstagramPostOption = { id: string; caption: string; url: string | null };

export async function listInstagramPosts(credentials: InstagramCredentials): Promise<InstagramPostOption[]> {
  const payload = credentials.source === "meta"
    ? await graphRequest(credentials, `/${encodeURIComponent(credentials.igUserId)}/media?fields=id,caption,permalink&limit=50`)
    : await zernioFetch("/external-posts?" + new URLSearchParams({
        accountId: credentials.accountRef ?? "", platform: "instagram", limit: "50",
      }), { token: credentials.token, timeoutMs: 8_000 });
  const response = payload as { data?: unknown; posts?: unknown } | null;
  const entries = response?.posts ?? response?.data;
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((row: Record<string, unknown> | null) => {
    if (!row) return [];
    const id = credentials.source === "meta" ? row.id : row.platformPostId;
    if (typeof id !== "string" || !/^\d{1,40}$/.test(id)) return [];
    const description = row.caption ?? row.content ?? row.text;
    const link = row.permalink ?? row.platformPostUrl ?? row.url;
    return [{
      id,
      caption: typeof description === "string" ? description.slice(0, 150) : "",
      url: typeof link === "string" && /^https:\/\/(www\.)?instagram\.com\//i.test(link) ? link : null,
    }];
  });
}

export async function subscribeInstagramComments(credentials: InstagramCredentials) {
  const path = `/${encodeURIComponent(credentials.igUserId)}/subscribed_apps`;
  const subscriptions = await graphRequest(credentials, path) as { data?: { id: string; subscribed_fields?: string[] }[] } | null;
  const appId = getEnv().META_APP_ID;
  const existing = (appId ? subscriptions?.data?.find(item => item.id === appId) : subscriptions?.data?.[0])?.subscribed_fields ?? [];
  if (existing.includes("comments") && existing.includes("messages")) return;
  const subscribed = Array.from(new Set([...existing, "comments", "messages", "messaging_postbacks"]));
  await graphRequest(credentials, path, { subscribed_fields: subscribed.join(",") });
}
