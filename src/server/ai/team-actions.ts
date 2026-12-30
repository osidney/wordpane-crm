import { tasksEnabled } from "@/server/tasks/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { saveProposal } from "@/server/proposals/service";
import { proposalInput } from "@/lib/proposals";
import { addDaysISO, todayInTz } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { getSql } from "@/lib/db";
import {
  allowedPlan,
  automatic,
  outputSchema,
  type Agent,
  type PlanStep,
  type Output,
} from "@/lib/agent-team";
import type { SessionContext } from "@/lib/auth/session";
import { readCrmAccess, canReadConversation } from "@/server/access/scope";
import { canUseModule } from "@/lib/auth/crm-access";
import { createTask } from "@/server/tasks/service";
import { TaskError } from "@/server/tasks/model";
import { ActionRefusal, stageRefusal } from "./action-refusal";
import { upsertFicha } from "@/server/bot/ficha";
import { moverEtapaPorElCerebro } from "@/server/bot/stage";
import { publish } from "@/server/events/bus";
import { followupEnabled } from "@/server/followup/access";
import { followupCommand } from "@/server/followup/service";

export async function publisher(org: string, revision: number) {
  const [m] =
    await getSql()`select v.actor from agent_team_version v join member m on m.organization_id=v.organization_id and m.user_id=v.actor where v.organization_id=${org} and v.revision=${revision} and m.role='owner'`;
  if (!m) throw Error("owner");
  return {
    organizationId: org,
    userId: String(m.actor),
    role: "owner",
    access: await readCrmAccess(org, m.actor),
  };
}
export async function pickMember(org: string, thread: string, ids?: string[]) {
  if (!ids?.length) return null;
  const pg = getSql();
  const candidates =
    await pg`select m.id,m.role,m.user_id from member m left join conversation c on c.organization_id=m.organization_id and c.assignee_id=m.id and not c.archived and not c.is_test where m.organization_id=${org} and m.id=any(${pg.array(ids)}::text[]) group by m.id order by count(c.id),m.id`;
  for (const m of candidates) {
    const s = {
      organizationId: org,
      userId: m.user_id,
      role: m.role,
      access: await readCrmAccess(org, m.user_id),
    };
    if (
      canUseModule(s, "inbox", true) &&
      (await canReadConversation(s, thread))
    )
      return String(m.id);
  }
  return null;
}
export async function execute(
  s: SessionContext,
  thread: string,
  contact: string,
  a: Agent,
  { action, detail }: Output,
) {
  const org = s.organizationId;
  if (
    action === "none" ||
    action === "human" ||
    !a.permissions.includes(action) ||
    !canUseModule(s, "inbox", true) ||
    !(await canReadConversation(s, thread))
  )
    throw Error("access");
  if (
    (action === "offer" || action === "discount") &&
    a.permissions.includes("catalog") &&
    canUseModule(s, "proposals", true) &&
    (await proposalsEnabled(org))
  ) {
    const { product, rate } = await productFor(org, a, action, detail);
    const date = addDaysISO(
      todayInTz(new Date(), await businessTimezone(org)),
      7,
    );
    return saveProposal(
      org,
      s.userId,
      proposalInput.parse({
        title: product.name,
        contactId: contact,
        billingType: "PIX",
        validUntil: date,
        dueDate: date,
        visibleFields: [],
        items: [
          {
            name: product.name,
            productId: product.id,
            description: product.description ?? "",
            quantity: 1,
            unitCents: Math.round((product.unit_cents * (100 - rate)) / 100),
          },
        ],
      }),
    );
  }
  if (action === "followup")
    return followupCommand(s, {
      op: "create",
      conversation: thread,
      title: detail.trim().slice(0, 140) || "Retornar contato",
      steps: [{ mode: "review", hours: a.policy?.hours ?? 24 }],
    });
  if (action === "task" && canUseModule(s, "tasks", true) && (await tasksEnabled(org))) {
    try {
      return await createTask(s, {
        title: detail.slice(0, 140) || "Retornar contato",
        links: [{ kind: "conversation", id: thread }],
      });
    } catch (error) {
      if (error instanceof TaskError && error.status === 422)
        throw new ActionRefusal({ action: "task", code: "task_invalid", message: "Confira os dados obrigatórios da tarefa." });
      throw error;
    }
  }
  if (
    action === "qualify" &&
    canUseModule(s, "contacts", true) &&
    detail.trim() &&
    (await upsertFicha({
      organizationId: org,
      contactId: contact,
      ficha: { interesse: detail },
    }))
  )
    return;
  if (action === "stage" && canUseModule(s, "pipeline", true)) {
    const result = await moverEtapaPorElCerebro({
      organizationId: org,
      conversationId: thread,
      stage: detail,
      agentSnapshot: { id: a.id, name: a.name, template: a.policy?.hidePortrait ? undefined : a.policy?.template },
    });
    if (!result.ok) throw stageRefusal(result);
    publish(org, { type: "pipeline.updated", data: {} });
    if (result.changed) publish(org, { type: "conversation.updated", data: { conversation: { id: thread } } });
    return { stageChanged: result.changed, suggested: result.suggested };
  }
  throw Error("action");
}

async function productFor(
  org: string,
  a: Agent,
  action: "offer" | "discount",
  detail: string,
) {
  const products =
    await getSql()`select id,name,description,unit_cents from proposal_product where organization_id=${org} and archived_at is null and lower(name)=lower(${detail.trim()}) limit 2`;
  const product = products[0];
  const rate = action === "discount" ? a.policy?.discountPercent : 0;
  if (!product || products.length !== 1 || rate == null) throw Error("catalog");

  if (!(product.unit_cents > 0)) throw Error("catalog");
  return { product, rate };
}

const modules = {
  task: "tasks",
  qualify: "contacts",
  stage: "pipeline",
  followup: "inbox",
  offer: "proposals",
  discount: "proposals",
} as const;

export function canApplyPlan(s: SessionContext, a: Agent, input: unknown) {
  const parsed = outputSchema.safeParse(input);
  return (
    parsed.success &&
    allowedPlan(a, parsed.data) &&
    parsed.data.plan!.every((step) =>
      canUseModule(s, modules[step.action], true),
    )
  );
}

// Resolve all static dependencies before the first write. The individual services
// remain authoritative and recheck live business rules at the time of execution.
async function preflight(
  org: string,
  contact: string,
  a: Agent,
  plan: PlanStep[],
) {
  for (const { action, detail } of plan) {
    if (action === "task" && !(await tasksEnabled(org))) throw Error("tasks");
    if (action === "followup" && !(await followupEnabled(org)))
      throw Error("followup");
    if (action === "offer" || action === "discount") {
      if (!(await proposalsEnabled(org))) throw Error("proposals");
      await productFor(org, a, action, detail);
    }
    if (action === "stage") {
      const rows =
        await getSql()`select dest.id from lead l join pipeline_stage current_stage on current_stage.id=l.stage_id and current_stage.organization_id=l.organization_id
 join pipeline_stage dest on dest.organization_id=l.organization_id and dest.funnel_id=current_stage.funnel_id
 where l.organization_id=${org} and l.contact_id=${contact} and l.removed_from_funnel_at is null and current_stage.kind='open' and dest.kind='open' and dest.position>current_stage.position and (dest.id=${detail} or lower(dest.name)=lower(${detail})) limit 2`;
      if (rows.length !== 1) throw Error("stage");
    }
  }
}

export async function executePlan(
  s: SessionContext,
  turn: string,
  thread: string,
  contact: string,
  a: Agent,
  input: Output,
  state: "thinking" | "applying",
  current: () => Promise<{
    a?: Agent;
    c: { contact: string };
    r: { [key: string]: unknown };
  } | null>,
) {
  const out = outputSchema.parse(input);
  const plan = out.plan;
  const org = s.organizationId,
    pg = getSql();
  if (
    !plan ||
    !canApplyPlan(s, a, out) ||
    !canUseModule(s, "inbox", true) ||
    !(await canReadConversation(s, thread)) ||
    (state === "thinking" && plan.some((step) => !automatic(a, step)))
  )
    throw Error("plan");
  await preflight(org, contact, a, plan);
  for (const [i, step] of plan.entries()) {
    const live = await current();
    if (
      !live ||
      live.a?.id !== a.id ||
      live.c.contact !== contact ||
      live.r.state !== state ||
      live.r.conversation_id !== thread
    )
      throw Error("stale");
    // Claim the index before calling a service. An interrupted write requires human
    // reconciliation. Replaying the turn must never retry an uncertain step.
    const [locked] =
      await pg`update agent_turn set actor=${s.userId},updated_at=now(),result=result||${JSON.stringify({ started: i + 1 })}::text::jsonb
 where organization_id=${org} and id=${turn} and conversation_id=${thread} and agent=${a.id} and state=${state}
 and result->'plan'=${JSON.stringify(plan)}::text::jsonb
 and coalesce((result->>'started')::int,0)=${i}
 and coalesce((result->>'completed')::int,0)=${i}
 returning id`;
    if (!locked) throw Error("claimed");
    const effect = await execute(s, thread, contact, a, {
      ...out,
      ...step,
      plan: undefined,
    });
    const followup =
      step.action === "followup" && effect && "followupId" in effect
        ? { followupId: effect.followupId }
        : {};
    const [done] =
      await pg`update agent_turn set updated_at=now(),result=result||${JSON.stringify({ ...followup, completed: i + 1, executed: i + 1 === plan.length })}::text::jsonb where organization_id=${org} and id=${turn} and state=${state} and (result->>'started')::int=${i + 1} returning id`;
    if (!done) throw Error("stale");
    // The output schema only permits stage as the last step.
    if (step.action === "stage") return effect;
  }
}

export async function failureReason(org: string, id: string, cause?: unknown) {
  const extra = cause instanceof ActionRefusal ? { actionIssue: cause.issue } : {};
  const [r] =
    await getSql()`update agent_turn set state='failed',
 result=(case when result?'graphRun' then result||jsonb_build_object('failurePhase',state,'failedAt',now()) else result end)||${JSON.stringify(extra)}::text::jsonb,
 reason=case when result?'actionIssue' then reason||' Envio não confirmado. Confira a conversa.'
 when result?'plan' then
 'Sequência com '||coalesce(result->>'completed','0')||' de '||jsonb_array_length(result->'plan')||' ações confirmadas. '||
 coalesce(${extra.actionIssue?.message ?? null}::text,'Confira o histórico antes de continuar.')
 else coalesce(${extra.actionIssue?.message ?? null}::text,'Falha no processamento. Revise a conversa.') end,updated_at=now()
 where organization_id=${org} and id=${id} and state in ('applying','thinking','sending') returning reason`;
  return (
    r?.reason ??
    "A ação não foi confirmada. Verifique o histórico antes de continuar."
  );
}
