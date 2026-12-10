import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import {
  discoverAccounts,
  disconnectAccount,
  extraInboxEnabled,
  listedAccounts,
  saveAccount,
  zernioError,
  sameOriginWrite,
} from "@/server/zernio/inbox-extra";

export const dynamic = "force-dynamic";
const form = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("discover"),
    token: z.string().trim().min(1).max(4096),
  }),
  z.object({
    action: z.literal("connect"),
    token: z.string().trim().min(1).max(4096),
    accountId: z.string().min(1).max(500),
  }),
  z.object({
    action: z.literal("disconnect"),
    accountId: z.string().min(1).max(500),
  }),
]);

export const GET = withAuth(async (session) => {
  if (!(await extraInboxEnabled(session.organizationId))) return new Response(null, { status: 404 });
  return Response.json({
    accounts: await listedAccounts(session.organizationId),
  });
});

export const POST = withAuth(async (session, request: Request) => {
  if (!sameOriginWrite(request))
    return apiError(403, "origin", "Origem inválida.");
  if (!(await extraInboxEnabled(session.organizationId))) return new Response(null, { status: 404 });
  if (!canConfigure(session.role))
    return apiError(
      403,
      "forbidden",
      "Somente administradores podem configurar canais.",
    );
  const parsed = await parseBody(request, form);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;
  if (input.action === "disconnect") {
    await disconnectAccount(session.organizationId, input.accountId);
    return Response.json({ ok: true });
  }
  try {
    const accounts = await discoverAccounts(input.token);
    if (input.action === "discover") return Response.json({ accounts });
    const account = accounts.find((a) => a.accountId === input.accountId);
    if (!account)
      return apiError(
        422,
        "unknown_account",
        "A conta não está disponível com esta chave.",
      );
    return await saveAccount(session.organizationId, input.token, account);
  } catch (error) {
    return zernioError(error);
  }
});
