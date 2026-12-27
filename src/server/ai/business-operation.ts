import { createHash, randomUUID } from "node:crypto";
import { agencyAction } from "@/app/(app)/agencias/actions";
import { manageAesthetics } from "@/app/(app)/esteticas/actions";
import { projectAction } from "@/app/(app)/projetos/actions";
import { savePetshop } from "@/app/(app)/petshops/actions";
import { manageFood } from "@/app/(app)/cardapios/actions";
import { manageSchedule } from "@/server/vertical-scheduling/actions";
import { changeLegalCase } from "@/server/legal/service";
import { quoteProperty } from "@/server/agro/service";
import { saveProposal } from "@/server/proposals/service";
import { proposalsEnabled } from "@/server/proposals/access";
import { tasksEnabled } from "@/server/tasks/access";
import { businessTimezone } from "@/server/analytics/period";
import { todayInTz } from "@/lib/time/slots";
import { proposalInput } from "@/lib/proposals";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import {
  isVerticalId,
  verticalCatalog,
  type VerticalId,
} from "@/lib/verticals";
import {
  operationSpec,
  type AssistedRecord,
  type BusinessOption,
} from "@/lib/business-operation";
import { conversationBusinessRecords } from "@/server/verticals/conversation";
import type { BusinessConversationRecord } from "@/lib/business-conversation";
import type { Agent } from "@/lib/agent-team";

type Choice = { module: VerticalId; records: AssistedRecord[] };
export async function reviewedRecords(
  s: SessionContext,
  a: Agent,
  turn: string,
  contact: string,
  consulted: string[],
  mode: string,
): Promise<Choice[]> {
  if (mode !== "copilot" && mode !== "auto") return [];
  const org = s.organizationId;
  const modules = (a.policy?.businessModules ?? []).filter(
    (id) =>
      isVerticalId(id) &&
      consulted.includes(verticalCatalog[id].name) &&
      (mode === "copilot" || !["legal", "clinic", "aesthetics"].includes(id)),
  );
  if (!modules.length) return [];
  const groups = await conversationBusinessRecords(s, contact, modules);
  const out: Choice[] = [];
  for (const { module, records } of groups) {
    if (!isVerticalId(module) || !modules.includes(module)) continue;
    const rows: AssistedRecord[] = records.map((r) => ({ ...r }));
    out.push({ module, records: rows });
    if (
      !a.policy?.businessActions?.includes(module) ||
      !canUseModule(s, "inbox", true) ||
      !canUseModule(s, module, true)
    )
      continue;
    if (
      module === "agro" &&
      (!canUseModule(s, "proposals", true) || !(await proposalsEnabled(org)))
    )
      continue;
    if (module === "aesthetics" && !canUseModule(s, "contacts")) continue;
    if (module === "food") {
      const local =
        await getSql()`select id from food_order where organization_id=${org} and contact_id=${contact} and source<>'ifood' and id=any(${records.map((r) => r.id)}::uuid[])`;
      for (const r of rows)
        if (local.some((o) => o.id === r.id))
          r.operation = option(turn, contact, module, r);
      continue;
    }
    for (const r of rows) {
      if (module === "petshop" && r.status === "Retirado" && !canUseModule(s, "contacts")) continue;
      if (
        (module === "aesthetics" ||
          (module === "petshop" && r.status === "Retirado")) &&
        (!canUseModule(s, "tasks", true) || !(await tasksEnabled(org)))
      )
        continue;
      r.operation = option(turn, contact, module, r);
    }
  }
  return out;
}
function option(
  turn: string,
  contact: string,
  module: VerticalId,
  r: BusinessConversationRecord,
): BusinessOption | undefined {
  const spec = operationSpec(module, r);
  if (!spec) return;
  const { action, ...fields } = spec;
  const token = createHash("sha256")
    .update(JSON.stringify([turn, contact, module, r, action]))
    .digest("hex");
  return { ...fields, token };
}

function form(data: Record<string, string>) {
  const f = new FormData();
  for (const [key, value] of Object.entries(data)) f.set(key, value);
  return f;
}
export type ApprovedInput = { text: string; day: string; unitCents: number };
export async function validateFields(
  org: string,
  op: BusinessOption,
  input: ApprovedInput,
) {
  if (op.text && !input.text) return "Preencha o texto da operação.";
  if (
    op.day &&
    (!input.day ||
      input.day < todayInTz(new Date(), await businessTimezone(org)))
  )
    return "Escolha uma data a partir de hoje.";
  if (op.price && input.unitCents < 1) return "Informe o valor do item.";
}

export async function performOperation(
  s: SessionContext,
  contact: string,
  module: VerticalId,
  r: BusinessConversationRecord,
  input: ApprovedInput,
): Promise<{ notice?: string; error?: string }> {
  const spec = operationSpec(module, r);
  if (!spec) throw Error("invalid");
  const org = s.organizationId;
  const q = new URL(r.href, "https://crm.invalid").searchParams;
  const { text, day, unitCents } = input;
  const id = r.id;
  switch (module) {
    case "clinic":
    case "barber":
      return manageSchedule(
        module,
        {},
        form({ op: "state", record: id, status: "confirmed" }),
      );
    case "projects":
      return projectAction(
        {},
        form({ op: "milestone", project: id, title: text, date: day }),
      );
    case "agency":
      return agencyAction(
        {},
        form({
          op: "project",
          account: q.get("conta")!,
          title: text,
          due: day,
        }),
      );
    case "aesthetics":
      return manageAesthetics(
        {},
        form({
          op: "followup",
          id,
          source: q.has("pacote") ? "package" : "appointment",
          dueOn: day,
          requestId: randomUUID(),
        }),
      );
    case "legal":
      await changeLegalCase(s, id, { op: "update", body: text, shared: false });
      return { notice: "Nota interna registrada." };
    case "food":
      return manageFood(
        q.get("loja")!,
        "transition",
        {},
        form({ order: id, next: spec.action }),
      );
    case "petshop": {
      if (spec.action === "reminder")
        return savePetshop({}, form({ op: "followup", id }));
      const [expected, status] =
        spec.action === "receive"
          ? ["booked", "received"]
          : spec.action === "start"
            ? ["received", "in_progress"]
            : ["in_progress", "ready"];
      return savePetshop({}, form({ op: "status", id, expected, status }));
    }
    case "agro": {
      if (!(await quoteProperty(org, id, contact)))
        return { error: "Propriedade indisponível." };
      const data = proposalInput.parse({
        agroPropertyId: id,
        contactId: contact,
        title: text,
        billingType: "PIX",
        validUntil: day,
        dueDate: day,
        visibleFields: [],
        items: [{ name: text, quantity: 1, unitCents }],
      });
      await saveProposal(org, s.userId, data);
      return { notice: "Cotação criada como rascunho em Propostas." };
    }
  }
}
