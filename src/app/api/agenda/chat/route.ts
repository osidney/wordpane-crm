import { connectionAllowed } from "@/server/channels/connection-access";
import { canReadConversation } from "@/server/access/scope";
import { meetingInvitation } from "@/lib/meeting-invite";
import { and,asc,eq,inArray } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isIsoDate } from "@/lib/time/calendar";
import { partsInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { getSettings } from "@/server/agenda/settings";
import { agendaEnabled, agendaDisabledResponse } from "@/server/agenda/flag";
import { createSessionBooking } from "@/server/agenda/service";
import { bookingPayload, bookingErrorResponse } from "@/server/agenda/http";
import { getGoogleCredentials } from "@/server/agenda/connectors/google-credentials";
import { textFits, textLimitMessage } from "@/server/channels/capabilities";
import { getConversation } from "@/server/inbox/queries";
import { accountAccess, extraInboxEnabled, sameOriginWrite, verifyThread } from "@/server/zernio/inbox-extra";
import { emailHistory } from "@/server/zernio/mail";

const ref = z.string().min(1).max(2048);
const target = z.union([z.object({conversationId:ref}), z.object({accountId:ref,thread:ref,parent:ref,proof:z.string().length(64)})]);
const action = z.discriminatedUnion("action", [
  z.object({action:z.literal("message"), target, id:z.uuid(), date:z.string(), time:z.string(), body:z.string().trim().min(1).max(10000)}),
  z.object({action:z.literal("meet"),customerReminders:z.boolean().optional(), target, startUtc:z.iso.datetime(),title:z.string().trim().min(1).max(150).optional(),hostName:z.string().trim().max(120).optional()}),
]);
const jobs = schema.scheduledChat;
const querySchema=z.union([z.object({conversationId:ref}),z.object({accountId:ref,thread:ref,proof:z.string().length(64)})]);

export const GET=withAuth(async(session,req:Request)=>{
  if (!agendaEnabled()) return agendaDisabledResponse();
  const parsed=querySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if(!parsed.success) return apiError(422,"query","Selecione uma conversa.");
  const dest=parsed.data, org=session.organizationId;
  let condition;
  if ("conversationId" in dest && !await canReadConversation(session,dest.conversationId)) return apiError(404,"missing","Conversa indisponível.");
  if ("conversationId" in dest) condition=eq(jobs.conversationId,dest.conversationId);
  else {
    if (!extraInboxEnabled() || !verifyThread(org,dest.accountId,dest.thread,dest.proof)) return apiError(403,"scope","Conversa indisponível.");
    const access=await connectionAllowed(session,"zernio:"+dest.accountId) && await accountAccess(org,dest.accountId);
    if(!access || !isEmailPlatform(access.platform)) return apiError(404,"mailbox","Caixa desconectada.");
    condition=and(eq(jobs.mailbox,dest.accountId),eq(jobs.thread,dest.thread));
  }
  const [items,settings]=await Promise.all([
    getDb().select({id:jobs.id,body:jobs.body,due:jobs.due,status:jobs.status}).from(jobs)
      .where(scoped(jobs.organizationId,org,condition,inArray(jobs.status,["pending","sending"]))).orderBy(asc(jobs.due)),
    getSettings(org),
  ]);
  return Response.json({items,timezone:settings.timezone},{headers:{"Cache-Control":"no-store"}});
});
export const POST = withAuth(async (session, req:Request) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  if (!sameOriginWrite(req)) return apiError(403,"origin","Origem inválida.");
  const parsed = await parseBody(req,action);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data, dest = input.target, org = session.organizationId;
  let recipient: string, channel: string;
  if ("conversationId" in dest) {
    const row = await getConversation(org,dest.conversationId);
    if (!row) return apiError(404,"missing","Conversa não encontrada.");
    channel = row.conversation.channel;
    recipient = row.contact.name || row.contact.phone || "Contato";
    if (input.action === "message" && !textFits(row.conversation.channel,input.body))
      return apiError(422,"length",textLimitMessage(row.conversation.channel));
  } else {
    if (!extraInboxEnabled() || !verifyThread(org,dest.accountId,dest.thread,dest.proof)) return apiError(403,"scope","Conversa indisponível.");
    const access = await connectionAllowed(session,"zernio:"+dest.accountId) && await accountAccess(org,dest.accountId);
    if (!access || !isEmailPlatform(access.platform)) return apiError(404,"missing","Caixa desconectada.");
    const history = await emailHistory({...access,accountId:dest.accountId},dest.thread,access.token);
    const parent = history.items.find(m=>m.id===dest.parent && m.canReply);
    if (!parent?.replyAddress) return apiError(422,"recipient","Destinatário indisponível.");
    recipient = parent.replyAddress;
    channel = "email";
  }
  const settings = await getSettings(org);
  if (input.action === "meet") {
    if (settings.connector !== "google" || !await getGoogleCredentials(org)) return apiError(409,"setup","Vincule o Google Calendar em Configurações → Agenda e selecione Google Meet.");
    try {
      const title = input.title || "Reunião com "+recipient;
      const [user] = await getDb().select({name:schema.user.name}).from(schema.user).where(eq(schema.user.id,session.userId)).limit(1);
      const hostName = input.hostName || user?.name || "Equipe de atendimento";
      const booking = await createSessionBooking({organizationId:org,creatorUserId:session.userId,customerReminders:input.customerReminders, startUtc:input.startUtc,title,hostName,
        conversationId:"conversationId" in dest ? dest.conversationId : undefined,
        reminderEmail:"thread" in dest ? {accountId:dest.accountId,thread:dest.thread,parent:dest.parent} : undefined,
        emailRecipient:"thread" in dest ? recipient : undefined, notes:"thread" in dest ? recipient : undefined,
        source:"manual",requireOffer:false});
      return Response.json({...bookingPayload(booking),inviteText:meetingInvitation(title,hostName,booking.booking.scheduledAt,settings.timezone,booking.booking.durationMinutes)},{status:201});
    } catch (e) { return bookingErrorResponse(e); }
  }
  const due = isIsoDate(input.date) && zonedWallClockToUtc(input.date,input.time,settings.timezone);
  if (!due || due.getTime()<=Date.now() || partsInTz(due.toISOString(),settings.timezone).time!==input.time)
    return apiError(422,"time","Escolha uma data e um horário futuros válidos no fuso da agenda.");
  const [created] = await getDb().insert(jobs).values({id:input.id,organizationId:org,creatorUserId:session.userId,recipient,channel,body:input.body,due,
    ...("conversationId" in dest ? {conversationId:dest.conversationId} : {mailbox:dest.accountId,thread:dest.thread,parent:dest.parent})})
    .onConflictDoNothing().returning({id:jobs.id});
  if (!created) {
    const [existing] = await getDb().select().from(jobs).where(scoped(jobs.organizationId,org,eq(jobs.id,input.id)));
    if (!existing || existing.body!==input.body || existing.due.getTime()!==due.getTime() ||
       ("conversationId" in dest ? existing.conversationId!==dest.conversationId : existing.mailbox!==dest.accountId || existing.thread!==dest.thread || existing.parent!==dest.parent))
      return apiError(409,"conflict","O identificador já foi usado em outro agendamento.");
  }
  return Response.json({id:input.id},{status:201});
});

export const DELETE = withAuth(async (session,req:Request) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  if (!sameOriginWrite(req)) return apiError(403,"origin","Origem inválida.");
  const parsed = await parseBody(req,z.object({id:z.uuid()}));
  if (!parsed.ok) return parsed.response;
  const [job] = await getSql()`select mailbox,conversation_id from scheduled_chat where id::text=${parsed.data.id} and organization_id=${session.organizationId}`;
  if (!job || (job.mailbox && !await connectionAllowed(session,"zernio:"+job.mailbox)) ||
      (job.conversation_id && !await canReadConversation(session,job.conversation_id))) return apiError(404,"missing","Agendamento indisponível.");
  const removed = await getDb().update(jobs).set({status:"cancelled"}).where(scoped(jobs.organizationId,session.organizationId,
    eq(jobs.id,parsed.data.id),eq(jobs.status,"pending"))).returning({id:jobs.id});
  return removed.length ? Response.json({ok:true}) : apiError(409,"changed","Esta mensagem já saiu da fila.");
});
