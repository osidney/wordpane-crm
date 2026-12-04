import {dispatchMeetingReminders,syncCancelledMeetings} from "./meeting-reminders";
import { and, asc, eq, lte, lt, like } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { sendText, SendError } from "@/server/inbox/send";
import { pausarIaTrasEnvioDeLaBandeja } from "@/server/inbox/pausa-manual";
import { accountAccess, extraInboxEnabled } from "@/server/zernio/inbox-extra";
import { replyToEmail } from "@/server/zernio/mail";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { agendaEnabled } from "./flag";
import { invoiceUrl } from "@/server/asaas/client";
import { paymentButtonLabel } from "@/server/asaas/types";

const jobs = schema.scheduledChat;
async function deliver(row: typeof jobs.$inferSelect) {
  const org = row.organizationId;
  if (row.conversationId) {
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
    const access = extraInboxEnabled() && row.mailbox && await accountAccess(org,row.mailbox);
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
      const rejected = error instanceof SendError && error.code !== "meta_unavailable";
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
