import { randomUUID } from "node:crypto";
import { shareUrl } from "@/server/sales/shares";
import { googleBookingReady } from "@/server/sales/booking-access";
import { isUazGroup } from "@/lib/uaz-account";
import { isDeepStrictEqual } from "node:util";
import { canUseModule } from "@/lib/auth/crm-access";
import { interactiveSchema } from "@/lib/uazapi-interactive";
import { prepareSend, SendError } from "@/server/inbox/send";
import { connectionAllowed } from "@/server/channels/connection-access";
import { canReadConversation } from "@/server/access/scope";
import { meetingInvitation } from "@/lib/meeting-invite";
import { and,asc,eq,inArray,sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { scheduledChatDue } from "@/server/agenda/chat-time";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { getSettings } from "@/server/agenda/settings";
import { canConfirmManually } from "@/server/agenda/manual-confirmation";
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
  z.object({action:z.literal("group-link"),target:z.object({conversationId:ref}),title:z.string().trim().min(1).max(150)}),
  z.object({action:z.literal("interactive"), target:z.object({conversationId:ref}), id:z.uuid(), date:z.iso.date(),
    time:z.string().regex(/^\d{2}:\d{2}$/), interactive:interactiveSchema}),
  z.object({action:z.literal("message"), target, id:z.uuid(), date:z.string(), time:z.string(), body:z.string().trim().min(1).max(10000)}),
  z.object({action:z.literal("meet"),leadId:z.string().trim().min(1).max(128).optional(),customerReminders:z.boolean().optional(),
    notifyCustomer:z.boolean().optional(), origin:z.enum(["inbox","agenda"]).optional(),
    target, startUtc:z.iso.datetime(),title:z.string().trim().min(1).max(150).optional(),hostName:z.string().trim().max(120).optional()}),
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
    if (!(await extraInboxEnabled(org)) || !verifyThread(org,dest.accountId,dest.thread,dest.proof)) return apiError(403,"scope","Conversa indisponível.");
    const access=await connectionAllowed(session,"zernio:"+dest.accountId) && await accountAccess(org,dest.accountId);
    if(!access || !isEmailPlatform(access.platform)) return apiError(404,"mailbox","Caixa desconectada.");
    condition=and(eq(jobs.mailbox,dest.accountId),eq(jobs.thread,dest.thread));
  }
  const [items,settings]=await Promise.all([
    getDb().select({id:jobs.id,body:jobs.body,due:jobs.due,status:jobs.status,audio:sql<boolean>`${jobs.audioDigest} is not null`,interactiveType:sql<string | null>`${jobs.interactive}->>'type'`}).from(jobs)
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
  const notify = input.action === "meet" && input.notifyCustomer === true;
  if (notify && !("conversationId" in dest))
    return apiError(422, "recipient", "A confirmação automática exige uma conversa individual do CRM.");
  if ("conversationId" in dest) {
    if (!canUseModule(session, "inbox", true) || !canUseModule(session, "calendar", true))
      return apiError(403, "permission", "Seu perfil não permite agendar mensagens ou reuniões.");
    if (!await canReadConversation(session, dest.conversationId))
      return apiError(404, "missing", "Conversa indisponível.");
  }
  const canLinkDeal = "conversationId" in dest && canUseModule(session, "pipeline", true);
  if (input.action === "meet" && input.leadId && !canLinkDeal)
    return apiError(403, "permission", "Não é possível vincular uma negociação a esta reunião.");
  let group=false;
  let contactId: string | undefined;
  let recipient: string, channel: string;
  if ("conversationId" in dest) {
    const row = await getConversation(org,dest.conversationId);
    if (!row) return apiError(404,"missing","Conversa não encontrada.");
    channel = row.conversation.channel;
    contactId = row.contact.id;
    group=channel==="whatsapp" && isUazGroup(row.contact.waIdentity);
    if (notify && (group || row.conversation.isTest || row.conversation.archived || row.contact.archivedAt))
      return apiError(409, "recipient", "Escolha uma conversa individual ativa para confirmar a reunião.");
    if(group && (row.conversation.isTest || input.action==="interactive"))return apiError(409,"group","Formato indisponível neste grupo.");
    recipient = row.contact.name || row.contact.phone || "Contato";
    if (input.action === "message" && !textFits(row.conversation.channel,input.body))
      return apiError(422,"length",textLimitMessage(row.conversation.channel));
  } else {
    if (!(await extraInboxEnabled(org)) || !verifyThread(org,dest.accountId,dest.thread,dest.proof)) return apiError(403,"scope","Conversa indisponível.");
    const access = await connectionAllowed(session,"zernio:"+dest.accountId) && await accountAccess(org,dest.accountId);
    if (!access || !isEmailPlatform(access.platform)) return apiError(404,"missing","Caixa desconectada.");
    const history = await emailHistory({...access,accountId:dest.accountId},dest.thread,access.token);
    const parent = history.items.find(m=>m.id===dest.parent && m.canReply);
    if (!parent?.replyAddress) return apiError(422,"recipient","Destinatário indisponível.");
    recipient = parent.replyAddress;
    channel = "email";
  }
  const settings = await getSettings(org);
  if(input.action==="group-link"){
    if (!group || !await googleBookingReady(org, settings))
      return apiError(409, "setup", "Confira o grupo e a conexão com o Google Agenda.");
    const id=randomUUID();
    await getSql()`insert into group_booking_share(id,organization_id,conversation_id,title,expires_at)
    values(${id},${org},${input.target.conversationId},${input.title},now()+interval '30 days')`;
    return Response.json({url:shareUrl(id)},{headers:{"Cache-Control":"no-store"}});
  }
  if (input.action === "meet") {
    if (notify && (!contactId || !await canConfirmManually(org, settings.meetingNotices, contactId, true)))
      return apiError(409, "no_channel", "Nenhum canal disponível para confirmar com este contato. Revise a Agenda ou desmarque a confirmação automática.");
    if (settings.connector !== "google" || !await getGoogleCredentials(org)) return apiError(409,"setup","Vincule o Google Calendar em Configurações → Agenda e selecione Google Meet.");
    try {
      const title = input.title || "Reunião com "+recipient;
      const [user] = await getDb().select({name:schema.user.name}).from(schema.user).where(eq(schema.user.id,session.userId)).limit(1);
      const hostName = input.hostName || user?.name || "Equipe de atendimento";
      const booking = await createSessionBooking({organizationId:org,creatorUserId:session.userId,customerReminders:group?false:input.customerReminders, startUtc:input.startUtc,title,hostName,
        noticeOrigin: notify ? input.origin ?? "inbox" : undefined,
        conversationId:"conversationId" in dest ? dest.conversationId : undefined,
        leadId:canLinkDeal ? input.leadId : null,
        reminderEmail:"thread" in dest ? {accountId:dest.accountId,thread:dest.thread,parent:dest.parent} : undefined,
        emailRecipient:"thread" in dest ? recipient : undefined, notes:"thread" in dest ? recipient : undefined,
        source:"manual",requireOffer:false});
      const noticeQueued = Boolean(booking.booking.noticeContext?.origin);
      return Response.json({
        ...bookingPayload(booking),
        ...(noticeQueued ? { noticeQueued } : {
          inviteText: meetingInvitation(title,hostName,booking.booking.scheduledAt,settings.timezone,booking.booking.durationMinutes),
        }),
      },{status:201});
    } catch (e) { return bookingErrorResponse(e); }
  }
  const due = scheduledChatDue(input.date,input.time,settings.timezone);
  if (!due)
    return apiError(422,"time","Escolha uma data e um horário futuros válidos no fuso da agenda.");
  const body = input.action === "interactive" ? input.interactive.text : input.body;
  const interactive = input.action === "interactive" ? input.interactive : null;
  const db = getDb();
  const match = scoped(jobs.organizationId,org,eq(jobs.id,input.id));
  const hasSameContent = (existing: typeof jobs.$inferSelect | undefined) =>
    !!existing && !existing.audioDigest && existing.body === body && existing.due.getTime() === due.getTime() &&
    isDeepStrictEqual(existing.interactive, interactive) &&
    (input.action !== "interactive" || existing.creatorUserId === session.userId) &&
    ("conversationId" in dest ? existing.conversationId === dest.conversationId
      : existing.mailbox === dest.accountId && existing.thread === dest.thread && existing.parent === dest.parent);
  const conflict = () => apiError(409,"conflict","O identificador já foi usado em outro agendamento.");
  let delivery: { expectedUazInstance: string; expectedPhone: string } | undefined;
  if(group && input.action==="message" && "conversationId" in dest){
    try{
      const sendTarget=await prepareSend(dest.conversationId,org,false,"group-message");
      if(!sendTarget.uazapi?.instanceId || !isUazGroup(sendTarget.recipient))return apiError(409,"group","Confira a conexão do grupo.");
      delivery={expectedUazInstance:sendTarget.uazapi.instanceId,expectedPhone:sendTarget.recipient};
    }catch(e){if(e instanceof SendError)return apiError(409,e.code,e.message);throw e;}
  }
  if (input.action === "interactive") {
    const [existing] = await db.select().from(jobs).where(match);
    if (existing) return hasSameContent(existing) ? Response.json({id:input.id},{status:201}) : conflict();
    if (channel !== "whatsapp") return apiError(409,"channel","Botões e carrosséis exigem uma conexão Uazapi.");
    try {
      const sendTarget = await prepareSend(input.target.conversationId, org, false, true);
      if (!sendTarget.uazapi?.instanceId) return apiError(409,"not_connected","Esta conversa não está conectada pela Uazapi.");
      delivery = { expectedUazInstance: sendTarget.uazapi.instanceId, expectedPhone: sendTarget.recipient };
    } catch (error) {
      if (error instanceof SendError) return apiError(error.code === "sandbox_violation" ? 403 : 409,error.code,error.message);
      throw error;
    }
  }
  const [created] = await db.insert(jobs).values({id:input.id,organizationId:org,creatorUserId:session.userId,recipient,channel,body,due,interactive,...delivery,
    ...("conversationId" in dest ? {conversationId:dest.conversationId} : {mailbox:dest.accountId,thread:dest.thread,parent:dest.parent})})
    .onConflictDoNothing().returning({id:jobs.id});
  if (!created) {
    const [existing] = await db.select().from(jobs).where(match);
    if (!hasSameContent(existing)) return conflict();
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
