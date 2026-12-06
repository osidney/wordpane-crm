import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { mailboxSettings } from "@/lib/mailbox";
import { mailboxAdmin, mailboxEnabled } from "@/server/mailbox/access";
import { connectMailbox, mailboxGrants, mailboxSettingsView } from "@/server/mailbox/accounts";
import { mismoOrigen } from "@/server/oauth/puerta";
import { MailboxError } from "@/server/mailbox/transport";

export const GET = withAuth(async (session, _req: Request) => {
  if (!mailboxAdmin(session) || !await mailboxEnabled(session.organizationId)) return apiError(404,"mailbox","Módulo indisponível.");
  return Response.json(await mailboxSettingsView(session.organizationId), {headers:{"Cache-Control":"private, no-store"}});
});
const update = z.discriminatedUnion("action",[
  z.object({action:z.literal("connect"),settings:mailboxSettings}),
  z.object({action:z.literal("grants"), id:z.uuid(), active:z.boolean(), grants:mailboxSettings.shape.grants}),
]);
export const POST = withAuth(async (session,req:Request) => {
  if (!mismoOrigen(req)) return apiError(403,"origin","Origem não autorizada.");
  if (!mailboxAdmin(session) || !await mailboxEnabled(session.organizationId)) return apiError(404,"mailbox","Módulo indisponível.");
  const form = await parseBody(req,update);
  if (!form.ok) return form.response;
  try {
    if (form.data.action === "connect") await connectMailbox(session.organizationId,form.data.settings);
    else await mailboxGrants(session.organizationId,form.data.id,form.data.grants,form.data.active);
    return Response.json({ok:true});
  } catch (error) {
    if (error instanceof MailboxError) return apiError(error.status,"mailbox",error.message);
    throw error;
  }
});
