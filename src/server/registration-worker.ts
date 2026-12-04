import { sql } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { sendText, SendError } from "./inbox/send";
import { publish } from "./events/bus";

type Status = "failed" | "uncertain";
type Job = {
  token_hash: string;
  organization_id: string;
  conversation_id: string | null;
  provider: string;
  sender_ref: string;
  recipient: string;
  kind: string;
};

async function registerIssue(job: Job, status: Status, text: string) {
  const note = await getDb().transaction(async (tx) => {
    const rows = await tx.execute(
      sql`update registration_completion set status=${status} where token_hash=${job.token_hash} and status='sending' returning token_hash`,
    );
    if (!rows.length || !job.conversation_id) return;
    const [created] = await tx
      .insert(schema.conversationNote)
      .values({
        id: newId("conversationNote"),
        organizationId: job.organization_id,
        conversationId: job.conversation_id,
        texto: text,
      })
      .returning();
    return created;
  });
  if (note)
    publish(job.organization_id, {
      type: "note.new",
      data: {
        conversationId: note.conversationId,
        note: {
          id: note.id,
          conversationId: note.conversationId,
          texto: note.texto,
          createdAt: note.createdAt.toISOString(),
          autor: null,
          puedeBorrar: false,
        },
      },
    });
}

export async function dispatchRegistrationConfirmations() {
  const db = getSql();
  // A crash after provider acceptance has an ambiguous result. Never automatically resend it.
  const overdue = await db<
    Job[]
  >`select * from registration_completion where status='sending' and claimed_at < now()-interval '15 minutes' limit 10`;
  for (const job of overdue)
    await registerIssue(
      job,
      "uncertain",
      "Não foi possível confirmar o envio da mensagem de cadastro pelo WhatsApp. Confira o histórico antes de reenviar.",
    );
  for (let n = 0; n < 10; n++) {
    const [job] = await db<
      Job[]
    >`update registration_completion set status='sending',claimed_at=now()
      where token_hash=(select token_hash from registration_completion where status='pending' order by completed_at limit 1 for update skip locked) returning *`;
    if (!job) break;
    try {
      if (!job.conversation_id)
        throw new SendError("not_connected", "Conversa indisponível.");
      await sendText({
        conversationId: job.conversation_id,
        organizationId: job.organization_id,
        text:
          job.kind === "billing"
            ? "Recebemos os dados do seu cadastro de faturamento. Você já pode continuar o atendimento por aqui."
            : "Recebemos os dados do seu cadastro. Você já pode continuar o atendimento por aqui.",
        expectedPhone: job.recipient,
        ...(job.provider === "uazapi"
          ? { expectedUazInstance: job.sender_ref }
          : { expectedMetaPhoneNumberId: job.sender_ref }),
      });
    } catch (error) {
      const definite =
        error instanceof SendError &&
        [
          "window_closed",
          "not_connected",
          "reconnect_required",
          "sandbox_violation",
          "message_limit",
        ].includes(error.code);
      const reason = definite
        ? error.code === "window_closed"
          ? "A janela de atendimento do WhatsApp encerrou."
          : "Verifique o canal e o destinatário."
        : "Confira o histórico antes de reenviar.";
      await registerIssue(
        job,
        definite ? "failed" : "uncertain",
        `Cadastro salvo. ${definite ? "A confirmação pelo WhatsApp não foi enviada." : "O envio da confirmação pelo WhatsApp ficou inconclusivo."} ${reason}`,
      );
      continue;
    }
    await db`update registration_completion set status='sent' where token_hash=${job.token_hash} and status='sending'`;
  }
}

export function startRegistrationConfirmations() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await dispatchRegistrationConfirmations();
    } catch {
      console.warn("[cadastro] Não foi possível processar as confirmações.");
    } finally {
      busy = false;
    }
  };
  setInterval(() => void tick(), 5000).unref();
}
