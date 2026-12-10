import { connectionAllowed } from "@/server/channels/connection-access";
import { eq } from "drizzle-orm";
import { getDb,schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { emailArchiveState,restoreEmail } from "@/server/zernio/archive";
import { canConfigure } from "@/lib/auth/roles";
import { dismissEmail, visibleEmails } from "@/server/zernio/dismiss-email";
import { emailHistory, listEmailThreads, replyToEmail } from "@/server/zernio/mail";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { signThread } from "@/server/zernio/inbox-extra";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import {
  accountAccess,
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
  parentId: ref.optional(),
});
const forbidden = () =>
  apiError(
    403,
    "account_scope",
    "A conversa não está disponível para esta conta.",
  );

export const GET = withAuth(async (session, request: Request) => {
  if (!(await extraInboxEnabled(session.organizationId))) return new Response(null, { status: 404 });
  const parsed = list.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success)
    return apiError(422, "invalid_query", "Selecione uma conta válida.");
  const { accountId, conversationId, proof, cursor } = parsed.data;
  const org = session.organizationId;
  const access = await connectionAllowed(session,"zernio:"+accountId) && await accountAccess(org, accountId);
  if (
    !access ||
    (conversationId &&
      !verifyThread(org, accountId, conversationId, proof ?? ""))
  )
    return forbidden();
  try {
    const { token } = access;
    if (isEmailPlatform(access.platform)) {
      const account = {accountId, name: access.name, platform: access.platform, connectedAt: access.connectedAt};
      if (conversationId) return Response.json(await emailHistory(account,conversationId,token));
      const page = await listEmailThreads(account,token,cursor);
      const visible = await visibleEmails(org, accountId, page.items);
      const rows=await emailArchiveState(org,access.mailbox,visible.items,!cursor,visible.removed);
      const t=schema.emailAssignment;
      const assignments=await getDb().select().from(t).where(scoped(t.organizationId,org,eq(t.mailbox,access.mailbox)));
      const owners=new Map(assignments.map(a=>[a.threadId,a.assigneeId]));
      return Response.json({next:page.next,removed:visible.removed,items:rows.map(t=>({...t,assigneeId:owners.get(t.id)??null,proof:signThread(org,accountId,t.id)}))});
    }
    return Response.json(
      conversationId
        ? await listMessages(accountId, conversationId, token, cursor)
        : await listThreads(org, accountId, token, cursor),
    );
  } catch (error) {
    return zernioError(error, isEmailPlatform(access.platform));
  }
});

export const POST = withAuth(async (session, request: Request) => {
  if (!sameOriginWrite(request))
    return apiError(403, "origin", "Origem inválida.");
  if (!(await extraInboxEnabled(session.organizationId))) return new Response(null, { status: 404 });
  const parsed = await parseBody(request, send);
  if (!parsed.ok) return parsed.response;
  const { accountId, conversationId, proof, text, requestId } = parsed.data;
  const access = await connectionAllowed(session,"zernio:"+accountId) && await accountAccess(session.organizationId, accountId);
  if (
    !access ||
    !verifyThread(session.organizationId, accountId, conversationId, proof)
  )
    return forbidden();
  try {
    const { token } = access;
    if (isEmailPlatform(access.platform)) {
      if (!parsed.data.parentId) return apiError(422,"missing_parent","Selecione um e-mail recebido para responder.");
      await replyToEmail({accountId, name:access.name, platform:access.platform, connectedAt:access.connectedAt},conversationId,token,text,requestId,parsed.data.parentId);
    } else await sendZernioMessage({
      token,
      accountId,
      conversationId,
      text,
      idempotencyKey: requestId,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return zernioError(error, isEmailPlatform(access.platform));
  }
});

export const DELETE = withAuth(async (session, request: Request) => {
  if (!(await extraInboxEnabled(session.organizationId))) return new Response(null, { status: 404 });
  if (!canConfigure(session.role) || !sameOriginWrite(request)) return forbidden();
  const parsed = await parseBody(request, send.pick({ accountId: true, conversationId: true, proof: true }));
  if (!parsed.ok) return parsed.response;
  const { accountId, conversationId, proof } = parsed.data;
  const org = session.organizationId;
  if (!verifyThread(org, accountId, conversationId, proof)) return forbidden();
  const access = await connectionAllowed(session,"zernio:"+accountId) && await accountAccess(org, accountId);
  if (!access || !isEmailPlatform(access.platform)) return forbidden();
  const dismissedAt = await dismissEmail(org, accountId, conversationId);
  await restoreEmail(org,access.mailbox,conversationId);
  return Response.json({ dismissedAt });
});
