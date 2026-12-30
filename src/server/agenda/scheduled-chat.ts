import { isUazGroup } from "@/lib/uaz-account";
import { canUseModule } from "@/lib/auth/crm-access";
import { canReadConversation, readCrmAccess } from "@/server/access/scope";
import {dispatchMeetingReminders,syncCancelledMeetings} from "./meeting-reminders";
import { and, asc, eq, lte, lt, like } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { sendMediaMessage, sendText, sendUazInteractive, SendError } from "@/server/inbox/send";
import { pausarIaTrasEnvioDeLaBandeja } from "@/server/inbox/pausa-manual";
import { accountAccess, extraInboxEnabled } from "@/server/zernio/inbox-extra";
import { replyToEmail } from "@/server/zernio/mail";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { agendaEnabled } from "./flag";
import { invoiceUrl } from "@/server/asaas/client";
import { paymentButtonLabel } from "@/server/asaas/types";

const jobs = schema.scheduledChat;
class ScheduledConnectionError extends Error {}

async function stillAuthorized(row: typeof jobs.$inferSelect) {
  if (!row.creatorUserId) return true;
  const [access] = await getSql()`select crm_can_use_connection(m.organization_id,
      coalesce(case when ${row.mailbox}::text is not null then 'zernio:'||${row.mailbox}::text end,
        (select crm_contact_connection(p.channel,p.wa_identity) from conversation c
          join contact p on p.id=c.contact_id and p.organization_id=c.organization_id
          where c.id=${row.conversationId} and c.organization_id=m.organization_id)),m.id) allowed
    from member m where m.organization_id=${row.organizationId} and m.user_id=${row.creatorUserId}`;
  return access?.allowed === true;
}
async function requireScheduledOperator(row: typeof jobs.$inferSelect, scope: "calendar" | "finance" = "calendar") {
  const { conversationId, organizationId, creatorUserId } = row;
  if (!conversationId || !creatorUserId) throw new ScheduledConnectionError("O responsável pelo agendamento não está mais disponível.");
  const [member] = await getSql()<{ role: string }[]>`
    select role from member where organization_id=${organizationId} and user_id=${creatorUserId}`;
  if (!member) throw new ScheduledConnectionError("O responsável pelo agendamento não faz mais parte da equipe.");
  const access = member.role !== "owner" ? await readCrmAccess(organizationId, creatorUserId) : undefined;
  const operator = { userId: creatorUserId, organizationId, role: member.role, access };
  const canOperate = scope === "finance" ? canUseModule(operator, "finance", true)
    : canUseModule(operator, "inbox", true) && canUseModule(operator, "calendar", true);
  if (!canOperate || !await canReadConversation(operator, conversationId))
    throw new ScheduledConnectionError(scope === "finance"
      ? "O responsável perdeu acesso à conversa ou ao Financeiro."
      : "O responsável perdeu acesso à conversa ou à agenda.");

  return {conversationId,organizationId,creatorUserId};
}
async function deliverScheduledContent(row: typeof jobs.$inferSelect) {
  const {conversationId,organizationId,creatorUserId}=await requireScheduledOperator(row);
  if (row.interactive) {
    await sendUazInteractive(organizationId, conversationId, row.interactive, row.expectedUazInstance ?? undefined, row.expectedPhone ?? undefined);
  } else {
    const { scheduledChatAudio: audio } = schema;
    const [file] = await getDb().select().from(audio).where(eq(audio.jobId, row.id));
    if (!file) throw new ScheduledConnectionError("O arquivo do áudio agendado não está disponível.");
    await sendMediaMessage({
      organizationId, conversationId, file, voz: file.voice,
      expectedPhone: row.expectedPhone ?? undefined,
      expectedUazInstance: row.expectedUazInstance ?? undefined,
      expectedMetaPhoneNumberId: row.expectedMetaPhoneNumberId ?? undefined,
    });
  }
  await pausarIaTrasEnvioDeLaBandeja(organizationId, conversationId, creatorUserId).catch(() => {});
}

async function deliver(row: typeof jobs.$inferSelect) {
  const org = row.organizationId;
  if (!await stillAuthorized(row)) throw new ScheduledConnectionError("O responsável perdeu acesso a esta conexão.");
  if (row.creatorUserId && row.id.startsWith("rec-manual-")) await requireScheduledOperator(row, "finance");
  if (row.audioDigest || row.interactive) return deliverScheduledContent(row);
  if (row.conversationId) {
    if(row.expectedPhone && isUazGroup(row.expectedPhone))await requireScheduledOperator(row);
    const lastLine = row.body.lastIndexOf("\n");
    const link = row.id.startsWith("rec-") && lastLine > 0
      ? invoiceUrl(row.body.slice(lastLine + 1))
      : null;
    const summary = link ? row.body.slice(0, lastLine) : row.body;
    await sendText({
      organizationId: org,
      conversationId: row.conversationId,
      text: row.body,
      expectedPhone: row.expectedPhone ?? undefined,
      expectedUazInstance: row.expectedUazInstance ?? undefined,
      expectedMetaPhoneNumberId: row.expectedMetaPhoneNumberId ?? undefined,
      ...(link ? {
        uazapiHistoryText: summary,
        uazapiButtons: { type: "buttons", text: summary, buttons: [{type: "URL", text: paymentButtonLabel, id: link}] },
      } : {}),
    });
    await pausarIaTrasEnvioDeLaBandeja(org,row.conversationId).catch(() => {});
  } else {
    const access = (await extraInboxEnabled(org)) && row.mailbox && await accountAccess(org,row.mailbox);
    if (!access || !row.mailbox || !row.thread || !row.parent || !isEmailPlatform(access.platform)) throw new Error("Caixa desconectada.");
    await replyToEmail({...access,accountId:row.mailbox},row.thread,access.token,row.body,row.id,row.parent);
  }
}

export async function dispatchScheduledChat() {
  const db = getDb();
  // Um envio interrompido após o aceite do provedor exige conferência humana.
  await db.update(jobs).set({status:"uncertain",detail:"Confira o histórico antes de reenviar."})
    .where(and(eq(jobs.status,"sending"),lt(jobs.claimed,new Date(Date.now()-15*60_000))));
  const due = await db.select({id:jobs.id,org:jobs.organizationId}).from(jobs)
    .where(and(eq(jobs.status,"pending"),agendaEnabled()?undefined:like(jobs.id,"rec-%"),lte(jobs.due,new Date()))).orderBy(asc(jobs.due)).limit(25);
  for (const candidate of due) {
    const match = scoped(jobs.organizationId,candidate.org,eq(jobs.id,candidate.id));
    const [row] = await db.update(jobs).set({status:"sending",claimed:new Date()})
      .where(and(match,eq(jobs.status,"pending"))).returning();
    if (!row) continue;
    let status = "sent", detail: string | null = null;
    try { await deliver(row); } catch (error) {
      const confirmationMissing = error instanceof SendError &&
        (error.code === "meta_unavailable" ||
          (row.audioDigest && error.code === "upload_failed") ||
          (row.interactive && error.code === "meta_error" && !error.providerRejectionStatus));
      const rejected = error instanceof ScheduledConnectionError || (error instanceof SendError && !confirmationMissing);
      status = rejected ? "failed" : "uncertain";
      detail = rejected ? error.message : "Envio sem confirmação. Confira a conversa.";
    }
    await db.update(jobs).set({status,detail}).where(match);
  }
}

let running = false;
export function startScheduledChat() {
  if ((!agendaEnabled() && process.env.ASAAS?.toLowerCase()!=="on") || process.env.NEXT_PHASE === "phase-production-build") return;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await Promise.all([dispatchScheduledChat(),...(agendaEnabled()?[dispatchMeetingReminders(),syncCancelledMeetings()]:[])]); } catch { console.error("[agenda] Falha ao consultar mensagens agendadas."); }
    finally { running = false; }
  };
  setInterval(() => void tick(),5000).unref();
  void tick();
}
