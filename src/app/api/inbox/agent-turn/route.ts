import { collectLearning } from "@/server/ai/team-learning";
import { readDocument } from "@/server/ai/team-document";
import { documentChannel } from "@/lib/agent-document";
import { sendMediaMessage } from "@/server/inbox/send";
import { pausarIaTrasEnvioDeLaBandeja } from "@/server/inbox/pausa-manual";
import { z } from "zod";
import { withAuth, parseBody, apiError } from "@/lib/api";
import { canReadConversation } from "@/server/access/scope";
import { getSql } from "@/lib/db";
import { published, context } from "@/server/ai/team-store";
import { valid, deliver, notify } from "@/server/ai/team-engine";
import {
  execute,
  canApplyPlan,
  executePlan,
  failureReason,
} from "@/server/ai/team-actions";
import { canUseModule } from "@/lib/auth/crm-access";

const denied = () => apiError(403, "forbidden", "Sem acesso a esta ação.");
const stale = () =>
  apiError(
    409,
    "expired",
    "Esta sugestão perdeu a validade. Confira a conversa.",
  );
export const GET = withAuth(async (s, req: Request) => {
  const org = s.organizationId,
    thread = new URL(req.url).searchParams.get("thread") ?? "";
  const { config, revision } = await published(org);
  if (!config.enabled) return Response.json(null);
  if (!(await canReadConversation(s, thread))) return denied();
  const c = await context(org, thread);
  if (!c) return Response.json(null);
  const mode = config.channels[c.channel] ?? "human";
  const [row] =
    await getSql()`select id,label,reason,state,result,agent,audit_sources is not null evidence from agent_turn where organization_id=${org} and conversation_id=${thread} and revision=${revision} and message_id=${c.latest} order by created_at desc limit 1`;
  const download = new URL(req.url).searchParams.get("document");
  if (download !== null) {
    if (!canUseModule(s, "inbox", true)) return denied();
    if (row?.id !== download || row.state !== "pending") return stale();
    const live = await valid(org, row.id);
    const ref = live?.r.result?.graphRun?.document;
    if (
      !ref ||
      !live?.a?.permissions.includes("attachPdf") ||
      !documentChannel(c.channel)
    )
      return denied();
    const file = await readDocument(org, ref).catch(() => null);
    if (!file) return stale();
    return new Response(new Uint8Array(file.data), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          "attachment; filename*=UTF-8''" + encodeURIComponent(file.fileName),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  }
  return Response.json({
    mode,
    live: c.live,
    turn: row && {
      ...row,
      evidence: s.role==="owner" && row.evidence && row.state==="pending",
      canLearn: !!row.agent && canUseModule(s, "inbox", true),
      agent: undefined,
      result:
        row.state === "pending" && c.live && (await valid(org, row.id))
          ? row.result
          : undefined,
    },
  });
});
const body = z.object({
  id: z.string().min(1).max(160),
  op: z.enum(["reject", "send", "apply", "sendDocument"]),
  reply: z.string().trim().max(2000).optional(),
});
export const POST = withAuth(async (s, req: Request) => {
  const b = await parseBody(req, body);
  if (!b.ok) return b.response;
  const org = s.organizationId,
    { id, op, reply } = b.data,
    pg = getSql();
  const current = await valid(org, id);
  if (!current?.a || current.r.state !== "pending") return stale();
  const { r, c, a } = current,
    thread = r.conversation_id;
  if (
    !(await canReadConversation(s, thread)) ||
    !canUseModule(s, "inbox", true)
  )
    return denied();
  if (
    op === "apply" &&
    (r.result?.plan
      ? !canApplyPlan(s, a, r.result)
      : !["task", "followup", "stage", "qualify"].includes(r.result?.action))
  )
    return denied();
  if (op === "send" && !reply) return stale();
  const document = r.result?.graphRun?.document;
  if (
    op === "sendDocument" &&
    (!a.permissions.includes("attachPdf") ||
      !document ||
      !documentChannel(c.channel))
  )
    return denied();
  if (op === "sendDocument" && (reply?.length ?? 0) > 1024)
    return apiError(422, "caption", "Use uma legenda de até 1.024 caracteres.");
  const file =
    op === "sendDocument"
      ? await readDocument(org, document).catch(() => null)
      : null;
  if (op === "sendDocument" && !file)
    return apiError(
      409,
      "missing",
      "PDF indisponível. Revise o documento no fluxo.",
    );
  const [lock] =
    await pg`update agent_turn set state=${op === "send" || op === "sendDocument" ? "sending" : op === "apply" ? "applying" : "rejected"},actor=${s.userId},updated_at=now() where organization_id=${org} and id=${id} and state='pending' returning id`;
  if (!lock) return stale();
  try {
    if (op === "sendDocument" && file) {
      const fresh = await valid(org, id);
      if (
        fresh?.r.state !== "sending" ||
        fresh.r.actor !== s.userId ||
        fresh.r.result?.graphRun?.document?.id !== document.id ||
        !fresh.a?.permissions.includes("attachPdf") ||
        fresh.c.channel !== c.channel ||
        fresh.c.contact !== c.contact ||
        !(await canReadConversation(s, thread))
      )
        throw Error("stale");
      const message = await sendMediaMessage({
        organizationId: org,
        conversationId: thread,
        file,
        caption: reply || undefined,
        ...(c.channel.startsWith("meta:")
          ? { expectedMetaPhoneNumberId: c.channel.slice(5) }
          : { expectedUazInstance: c.channel.split(":").slice(2).join(":") }),
      });
      await pg`update agent_turn set state='sent',sent_at=clock_timestamp(),updated_at=now(),
        result=result||${JSON.stringify({ documentMessageId: message.messageId, sentReply: reply ?? "" })}::text::jsonb
        where organization_id=${org} and id=${id} and state='sending'`;
      await pausarIaTrasEnvioDeLaBandeja(
        org,
        thread,
        s.userId,
        message.messageId,
      );
    }
    if (op === "send") await deliver(org, id, reply!);
    if (op === "apply") {
      if (!(await valid(org, id))) throw Error();
      if (r.result.plan)
        await executePlan(
          s,
          id,
          thread,
          c.contact,
          a,
          r.result,
          "applying",
          () => valid(org, id),
        );
      else await execute(s, thread, c.contact, a, r.result);
      await pg`update agent_turn set state='approved',updated_at=now() where organization_id=${org} and id=${id}`;
    }
    notify(org, thread);
    // Failure to save a suggestion must never trigger a second delivery.
    let learning: boolean | undefined;
    if (
      (op === "send" || op === "sendDocument") &&
      reply &&
      r.result?.reply &&
      r.result.reply.trim() !== reply.trim()
    ) {
      learning = await collectLearning(
        org,
        id,
        s.userId,
        "A equipe corrigiu a resposta.",
        reply,
        r.result.reply,
      ).catch(() => false);
    }
    return Response.json({ ok: true, learning });
  } catch (error) {
    const reason = await failureReason(org, id, error);
    notify(org, thread);
    return apiError(409, "failed", reason);
  }
});
