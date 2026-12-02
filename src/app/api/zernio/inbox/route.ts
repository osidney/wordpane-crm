import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import {
  accountToken,
  extraInboxEnabled,
  listMessages,
  listThreads,
  verifyThread,
  zernioError,
  sameOriginWrite,
} from "@/server/zernio/inbox-extra";
import { sendZernioMessage } from "@/server/zernio";

export const dynamic = "force-dynamic";
const ref = z.string().min(1).max(2048);
const list = z.object({
  accountId: ref,
  conversationId: ref.optional(),
  proof: z.string().length(64).optional(),
  cursor: z.string().max(4096).optional(),
});
const send = z.object({
  accountId: ref,
  conversationId: ref,
  proof: z.string().length(64),
  text: z.string().trim().min(1).max(10000),
  requestId: z.uuid(),
});
const forbidden = () =>
  apiError(
    403,
    "account_scope",
    "A conversa não está disponível para esta conta.",
  );

export const GET = withAuth(async (session, request: Request) => {
  if (!extraInboxEnabled()) return new Response(null, { status: 404 });
  const parsed = list.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success)
    return apiError(422, "invalid_query", "Selecione uma conta válida.");
  const { accountId, conversationId, proof, cursor } = parsed.data;
  const org = session.organizationId;
  const token = await accountToken(org, accountId);
  if (
    !token ||
    (conversationId &&
      !verifyThread(org, accountId, conversationId, proof ?? ""))
  )
    return forbidden();
  try {
    return Response.json(
      conversationId
        ? await listMessages(accountId, conversationId, token, cursor)
        : await listThreads(org, accountId, token, cursor),
    );
  } catch (error) {
    return zernioError(error);
  }
});

export const POST = withAuth(async (session, request: Request) => {
  if (!sameOriginWrite(request))
    return apiError(403, "origin", "Origem inválida.");
  if (!extraInboxEnabled()) return new Response(null, { status: 404 });
  const parsed = await parseBody(request, send);
  if (!parsed.ok) return parsed.response;
  const { accountId, conversationId, proof, text, requestId } = parsed.data;
  const token = await accountToken(session.organizationId, accountId);
  if (
    !token ||
    !verifyThread(session.organizationId, accountId, conversationId, proof)
  )
    return forbidden();
  try {
    await sendZernioMessage({
      token,
      accountId,
      conversationId,
      text,
      idempotencyKey: requestId,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return zernioError(error);
  }
});
