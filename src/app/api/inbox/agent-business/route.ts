import { getSettings } from "@/server/agenda/settings";
import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { canReadConversation } from "@/server/access/scope";
import { notify, valid } from "@/server/ai/team-engine";
import { failureReason } from "@/server/ai/team-actions";
import {
  performOperation,
  reviewedRecords,
  validateFields,
} from "@/server/ai/business-operation";

const stale = () =>
  apiError(
    409,
    "expired",
    "A sugestão ou o registro mudou. Atualize a conversa antes de continuar.",
  );
const forbidden = () => apiError(403, "denied", "Sem acesso à operação.");
const id = z.string().min(1).max(250);
const body = z
  .object({
    thread: id,
    turn: id,
    token: z.string().regex(/^[a-f0-9]{64}$/),
    confirm: z.literal(true),
    text: z.string().trim().max(140).default(""),
    day: z.union([z.iso.date(), z.literal("")]).default(""),
    unitCents: z.int().min(0).max(2147483647).default(0),
  })
  .strict();

async function resolve(
  s: SessionContext,
  thread: string,
  turn: string,
  state: "pending" | "applying",
) {
  if (!thread || !turn || !(await canReadConversation(s, thread))) return;
  const current = await valid(s.organizationId, turn);
  if (
    !current?.a ||
    current.r.conversation_id !== thread ||
    current.r.state !== state
  )
    return;
  const { a, r, c } = current;
  const consulted = r.result?.consultedModules;
  if (!Array.isArray(consulted) || !consulted.length) return;
  return {
    contact: c.contact,
    groups: await reviewedRecords(s, a, turn, c.contact, consulted, r.mode),
  };
}

export const GET = withAuth(async (s, req: Request) => {
  const q = new URL(req.url).searchParams;
  const result = await resolve(
    s,
    q.get("thread") ?? "",
    q.get("turn") ?? "",
    "pending",
  );
  if (!result) return stale();
  return Response.json(
    {
      groups: result.groups,
      timezone: (await getSettings(s.organizationId)).timezone,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});

export const POST = withAuth(async (s, req: Request) => {
  if (!canUseModule(s, "inbox", true)) return forbidden();
  const b = await parseBody(req, body);
  if (!b.ok) return b.response;
  const { turn, thread, token } = b.data;
  const org = s.organizationId;
  const find = async (state: "pending" | "applying") => {
    const context = await resolve(s, thread, turn, state);
    if (!context) return;
    for (const { module, records } of context.groups) {
      const record = records.find((r) => r.operation?.token === token);
      if (record?.operation)
        return {
          module,
          record,
          operation: record.operation,
          contact: context.contact,
        };
    }
  };
  const preview = await find("pending");
  if (!preview) return stale();
  const invalid = await validateFields(org, preview.operation, b.data);
  if (invalid) return apiError(422, "fields", invalid);
  const pg = getSql();
  // Mesmo bloqueio de enviar, descartar ou aplicar uma sugestão. Não repetir em caso de resultado incerto.
  const [lock] =
    await pg`update agent_turn set state='applying',actor=${s.userId},updated_at=now()
 where organization_id=${org} and id=${turn} and conversation_id=${thread} and state='pending' returning id`;
  if (!lock) return stale();
  try {
    const choice = await find("applying");
    if (!choice) {
      await pg`update agent_turn set state='cancelled',updated_at=now() where organization_id=${org} and id=${turn} and state='applying'`;
      return stale();
    }
    const { module, record, operation, contact } = choice;
    const feedback = await performOperation(s, contact, module, record, b.data);
    if (feedback.error || !feedback.notice) throw Error("unconfirmed");
    const audit = {
      businessOperation: { module, record: record.id, label: operation.label },
    };
    const [done] =
      await pg`update agent_turn set state='approved',reason=${"Equipe · " + operation.label},updated_at=now(),
    result=result||${JSON.stringify(audit)}::text::jsonb
    where organization_id=${org} and id=${turn} and state='applying' returning id`;
    if (!done) throw Error("unconfirmed");
    return Response.json({ notice: feedback.notice });
  } catch {
    await failureReason(org, turn);
    return apiError(
      409,
      "unconfirmed",
      "Confira o histórico do módulo antes de repetir. Não foi possível confirmar a operação.",
    );
  } finally {
    notify(org, thread);
  }
});
