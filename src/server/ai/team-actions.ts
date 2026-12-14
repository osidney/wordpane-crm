import { proposalsEnabled } from "@/server/proposals/access";
import { saveProposal } from "@/server/proposals/service";
import { proposalInput } from "@/lib/proposals";
import { addDaysISO, todayInTz } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { getSql } from "@/lib/db";
import type { Agent, Output } from "@/lib/agent-team";
import type { SessionContext } from "@/lib/auth/session";
import { readCrmAccess, canReadConversation } from "@/server/access/scope";
import { canUseModule } from "@/lib/auth/crm-access";
import { createTask } from "@/server/tasks/service";
import { upsertFicha } from "@/server/bot/ficha";
import { moverEtapaPorElCerebro } from "@/server/bot/stage";
import { publish } from "@/server/events/bus";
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
    const products =
      await getSql()`select id,name,description,unit_cents from proposal_product where organization_id=${org} and archived_at is null and lower(name)=lower(${detail.trim()}) limit 2`;
    const product = products[0];
    const rate = action === "discount" ? a.policy?.discountPercent : 0;
    if (!product || products.length !== 1 || rate == null)
      throw Error("catalog");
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
  if (action === "task" && canUseModule(s, "tasks", true))
    return createTask(s, {
      title: detail.slice(0, 140) || "Retornar contato",
      links: [{ kind: "conversation", id: thread }],
    });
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
    });
    if (result.ok) {
      publish(org, { type: "pipeline.updated", data: {} });
      return;
    }
  }
  throw Error("action");
}
