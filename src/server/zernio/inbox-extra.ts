import { zernioAdsProvider } from "@/lib/marketing";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { reviews } from "@/server/marketing/community-api";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { mismoOrigen } from "@/server/oauth/puerta";
import { apiError } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import {
  nativeZernioSettings,
  isEmailPlatform,
  type InboxAccount,
  type ZernioMessage,
  type ZernioThread,
} from "@/lib/zernio-inbox";
import { MetaApiError } from "@/lib/meta/client";
import { fetchZernioAccounts, zernioAccountName } from "./cuentas";
import { listEmailThreads } from "./mail";
import { zernioFetch } from "./index";

export { extraInboxEnabled } from "./module";
const table = schema.zernioInboxAccount;
export function sameOriginWrite(request: Request) {
  return (
    request.headers.get("sec-fetch-site") !== "cross-site" &&
    mismoOrigen(request) &&
    request.headers.get("content-type")?.split(";")[0]?.trim() ===
      "application/json"
  );
}

export function listedAccounts(org: string, includeProfiles = false) {
  return getDb()
    .select({
      accountId: table.accountId,
      name: table.displayName,
      platform: table.platform,
    })
    .from(table)
    .where(and(eq(table.organizationId, org), includeProfiles ? undefined : ne(table.platform, "googlebusiness")))
    .orderBy(table.platform, table.displayName);
}
const matchAccount = (org: string, ref: string) =>
  and(eq(table.organizationId, org), eq(table.accountId, ref));

export async function accountAccess(org: string, ref: string) {
  const [row] = await getDb()
    .select()
    .from(table)
    .where(and(matchAccount(org, ref), ne(table.platform, "googlebusiness")))
    .limit(1);
  return (
    row && { mailbox: row.id, connectedAt: row.connectedAt, platform: row.platform, name: row.displayName, token: decryptSecret({
      cipher: row.tokenCipher,
      iv: row.tokenIv,
      tag: row.tokenTag,
    }) }
  );
}

export async function discoverAccounts(token: string): Promise<InboxAccount[]> {
  return (await fetchZernioAccounts(token))
    .filter(
      (a) =>
        a._id &&
        a.platform &&
        a.isActive !== false &&
        a.enabled !== false &&
        !a.needsReconnection,
    )
    .map((a) => ({
      accountId: a._id,
      platform: a.platform!.toLowerCase(),
      name: zernioAccountName(a),
    }));
}

const pagination = z
  .object({ nextCursor: z.string().nullish(), hasMore: z.boolean().optional() })
  .optional();
const recordRef = z.object({ accountId: z.string() });
const conversations = z.object({
  data: z.array(
    recordRef.extend({
      id: z.string(),
      participantName: z.string().nullish(),
      participantPicture: z.string().nullish(),
      participantId: z.string().optional(),
      lastMessage: z.string().nullish(),
      updatedTime: z.string().nullish(),
      unreadCount: z.number().nullish(),
    }),
  ),
  pagination,
  meta: z
    .object({
      accountsSkipped: z.array(recordRef).optional(),
      failedAccounts: z.array(recordRef).optional(),
    })
    .optional(),
});
const messages = z.object({
  messages: z.array(
    recordRef.extend({
      id: z.string(),
      conversationId: z.string(),
      message: z.string().nullish(),
      direction: z.string(),
      createdAt: z.string(),
      attachments: z.array(z.unknown()).optional(),
    }),
  ),
  pagination,
});
const nextPage = (p: z.infer<typeof pagination>) =>
  p?.hasMore === false ? null : (p?.nextCursor ?? null);
export function signThread(org: string, accountId: string, thread: string) {
  return createHmac("sha256", getEnv().BETTER_AUTH_SECRET)
    .update(JSON.stringify(["zernio-inbox", org, accountId, thread]))
    .digest("hex");
}
export function verifyThread(
  org: string,
  accountId: string,
  thread: string,
  proof: string,
) {
  const expected = Buffer.from(signThread(org, accountId, thread));
  const given = Buffer.from(proof);
  return given.length === expected.length && timingSafeEqual(expected, given);
}
export async function listThreads(
  org: string,
  accountId: string,
  token: string,
  cursor?: string,
) {
  const query = new URLSearchParams({ accountId, limit: "30" });
  if (cursor) query.set("cursor", cursor);
  const page = conversations.parse(
    await zernioFetch("/inbox/conversations?" + query, {
      token,
      timeoutMs: 15000,
    }),
  );
  if (page.meta?.accountsSkipped?.some((a) => a.accountId === accountId))
    throw new MetaApiError("Sem caixa de mensagens para esta conta.", {
      status: 422,
    });
  if (page.meta?.failedAccounts?.some((a) => a.accountId === accountId))
    throw new MetaApiError("A plataforma não conseguiu consultar esta conta.", {
      status: 502,
    });
  const items: ZernioThread[] = page.data
    .filter((t) => t.accountId === accountId)
    .map((t) => ({
      id: t.id,
      proof: signThread(org, accountId, t.id),
      name: t.participantName || t.participantId || "Contato",
      picture: t.participantPicture?.startsWith("https://") ? t.participantPicture : null,
      preview: t.lastMessage ?? "",
      time: t.updatedTime && Number.isFinite(Date.parse(t.updatedTime)) ? t.updatedTime : undefined,
      unread: (t.unreadCount ?? 0) > 0,
      unreadCount: t.unreadCount ?? undefined,
    }));
  return { items, next: nextPage(page.pagination) };
}
export async function listMessages(
  accountId: string,
  thread: string,
  token: string,
  cursor?: string,
) {
  const query = new URLSearchParams({
    accountId,
    limit: "40",
    sortOrder: "desc",
  });
  if (cursor) query.set("cursor", cursor);
  const page = messages.parse(
    await zernioFetch(
      "/inbox/conversations/" +
        encodeURIComponent(thread) +
        "/messages?" +
        query,
      { token, timeoutMs: 15000 },
    ),
  );
  const items: ZernioMessage[] = page.messages
    .filter((m) => m.accountId === accountId && m.conversationId === thread)
    .map((m) => ({
      id: m.id,
      text:
        m.message ||
        (m.attachments?.length
          ? "Mensagem com anexo"
          : "Conteúdo indisponível"),
      time: m.createdAt,
      outgoing: m.direction === "outgoing",
    }))
    .sort((a, b) => a.time.localeCompare(b.time));
  return { items, next: nextPage(page.pagination) };
}
export async function saveAccount(
  org: string,
  token: string,
  account: InboxAccount,
) {
  if (zernioAdsProvider(account.platform))
    return apiError(422, "ads_account", "Conecte a conta de anúncios em Marketing → Contas conectadas.");
  if (Object.hasOwn(nativeZernioSettings, account.platform))
    return apiError(
      422,
      "native_channel",
      "Configure este canal na aba correspondente.",
    );
  // Uma conta conectada ao Zernio pode permitir apenas publicações.
  if (account.platform === "googlebusiness") {
    try {
      await reviews(token, { id: account.accountId, platform: account.platform, label: account.name, profile: "" });
    } catch {
      return apiError(422, "google_business_reviews", "Não foi possível consultar as avaliações. Confira o acesso ao Perfil da Empresa no Google pelo Zernio e tente novamente.");
    }
  } else if (isEmailPlatform(account.platform)) await listEmailThreads({...account, connectedAt: new Date()}, token);
  else await listThreads(org, account.accountId, token);
  const { cipher, iv, tag } = encryptSecret(token);
  const values = {
    platform: account.platform,
    displayName: account.name,
    tokenCipher: cipher,
    tokenIv: iv,
    tokenTag: tag,
  };
  await getDb()
    .insert(table)
    .values({
      id: randomUUID(),
      organizationId: org,
      accountId: account.accountId,
      ...values,
    })
    .onConflictDoUpdate({
      target: [table.organizationId, table.accountId],
      set: values,
    });
  return Response.json({ ok: true });
}
export async function disconnectAccount(org: string, ref: string) {
  await getDb().delete(table).where(matchAccount(org, ref));
}
export function zernioError(error: unknown, email = false) {
  const status = error instanceof MetaApiError ? error.status : 502;
  if (email && status === 409) {
    const details = error instanceof MetaApiError ? error.details : null;
    const code = details && typeof details === "object" ? JSON.stringify(details) : "";
    return apiError(409,"mail_conflict",code.includes("account_reconnect_required")
      ? "Reconecte a caixa de e-mail no Zernio e atualize esta conversa."
      : "A operação de e-mail ainda não foi confirmada. Atualize o histórico antes de repetir.");
  }
  if (email && status === 400) return apiError(422,"mail_refused","A Zernio recusou a resposta. Confira o endereço do destinatário e a configuração de envio da caixa.");
  if (status === 402) return apiError(402, "payment_required", "O Zernio exige uma forma de pagamento no workspace para enviar e-mails por esta conta.");
  if (status === 412) return apiError(412, "mail_precondition", "Confira as condições de envio da caixa no Zernio antes de tentar novamente.");
  if (status === 404) return apiError(404, "missing_message", "A mensagem foi movida ou excluída. Atualize a conversa.");
  if (status === 401 || status === 403)
    return apiError(
      422,
      "zernio_access",
      "Confira a chave, as permissões de mensagens e o plano da conta no Zernio.",
    );
  if (status === 400 || status === 422 || status === 409)
    return apiError(
      422,
      "zernio_refused",
      "O Zernio recusou a operação. Confira se a plataforma permite mensagens diretas nesta conta e nesta conversa.",
    );
  if (status === 429)
    return apiError(
      429,
      "rate_limit",
      "Limite do Zernio atingido. Tente novamente mais tarde.",
    );
  return apiError(
    502,
    "zernio_unavailable",
    "Sem confirmação do Zernio. Atualize a conversa antes de repetir um envio.",
  );
}
