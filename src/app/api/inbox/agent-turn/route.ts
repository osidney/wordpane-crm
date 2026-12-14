import { z } from "zod";
import { withAuth, parseBody, apiError } from "@/lib/api";
import { canReadConversation } from "@/server/access/scope";
import { getSql } from "@/lib/db";
import { published, context } from "@/server/ai/team-store";
import { valid, deliver, notify } from "@/server/ai/team-engine";
import { createTask } from "@/server/tasks/service";
import { upsertFicha } from "@/server/bot/ficha";
import { moverEtapaPorElCerebro } from "@/server/bot/stage";
import { publish } from "@/server/events/bus";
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
    await getSql()`select id,label,reason,state,result from agent_turn where organization_id=${org} and conversation_id=${thread} and revision=${revision} and message_id=${c.latest} order by created_at desc limit 1`;
  return Response.json({
    mode,
    live: c.live,
    turn: row && {
      ...row,
      result:
        row.state === "pending" && c.live && (await valid(org, row.id))
          ? row.result
          : undefined,
    },
  });
});
const body = z.object({
  id: z.string().min(1).max(160),
  op: z.enum(["reject", "send", "apply"]),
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
  const { action, detail } = r.result;
  if (
    op === "apply" &&
    (!a.permissions.includes(action) ||
      !["task", "stage", "qualify"].includes(action) ||
      !canUseModule(
        s,
        action === "task"
          ? "tasks"
          : action === "stage"
            ? "pipeline"
            : "contacts",
        true,
      ))
  )
    return denied();
  if (op === "send" && !reply) return stale();
  const [lock] =
    await pg`update agent_turn set state=${op === "send" ? "sending" : op === "apply" ? "applying" : "rejected"},actor=${s.userId},updated_at=now() where organization_id=${org} and id=${id} and state='pending' returning id`;
  if (!lock) return stale();
  try {
    if (op === "send") await deliver(org, id, reply!);
    if (op === "apply") {
      if (!(await valid(org, id))) throw Error();
      if (action === "task")
        await createTask(s, {
          title: detail || "Retornar contato",
          links: [{ kind: "conversation", id: thread }],
        });
      if (
        action === "qualify" &&
        !(await upsertFicha({
          organizationId: org,
          contactId: c.contact,
          ficha: { interesse: detail },
        }))
      )
        throw Error();
      if (action === "stage") {
        const result = await moverEtapaPorElCerebro({
          organizationId: org,
          conversationId: thread,
          stage: detail,
        });
        if (!result.ok) throw Error();
        publish(org, { type: "pipeline.updated", data: {} });
      }
      await pg`update agent_turn set state='approved',updated_at=now() where organization_id=${org} and id=${id}`;
    }
    notify(org, thread);
    return Response.json({ ok: true });
  } catch {
    await pg`update agent_turn set state='failed',updated_at=now() where organization_id=${org} and id=${id}`;
    return apiError(
      409,
      "failed",
      "A ação não foi confirmada. Verifique as permissões e o histórico antes de continuar.",
    );
  }
});
