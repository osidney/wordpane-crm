import { test, expect, vi, beforeEach } from "vitest";
import { defaultSlaSettings } from "@/lib/sla";
import {
  diagnose,
  overdueTask,
  prospectGoal,
} from "@/server/management/diagnose";

const stub = vi.hoisted(() => ({
  read: vi.fn(),
  cycles: vi.fn(),
  sla: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  getSql: () => stub.read,
  getDb: () => ({ execute: stub.cycles }),
}));
vi.mock("@/server/sla/settings", () => ({
  slaFor: stub.sla,
  slaSchedule: () => null,
}));
beforeEach(() => {
  vi.resetAllMocks();
  stub.sla.mockResolvedValue(null);
  stub.cycles.mockResolvedValue([]);
  stub.read.mockImplementation((parts: TemplateStringsArray) => {
    const q = parts.join(" ");
    if (q.includes("from member")) return [{ id: "owner" }];
    if (q.includes("from agent_knowledge")) return [{ id: "k" }];
    return [];
  });
});
test("interrompe antes de ler indicadores se não houver proprietário ativo na organização", async () => {
  stub.read.mockResolvedValueOnce([]);
  await expect(diagnose("other", "owner")).rejects.toThrow("proprietário");
  expect(stub.read).toHaveBeenCalledTimes(1);
  expect(stub.cycles).not.toHaveBeenCalled();
});
test("matriz prioriza pendência atrasada sem rebaixar uma tarefa importante", () => {
  expect(overdueTask("abc", 1)).toMatchObject({
    source: "abc",
    action: "priority",
    target: "2",
  });
  for (const priority of [2, 3]) {
    const item = overdueTask("abc", priority);
    expect(item.action).toBe("review");
    expect(item.target).toBeUndefined();
  }
});
test("módulos ausentes não geram avisos nem consultas às respectivas tabelas", async () => {
  expect(await diagnose("org", "owner")).toEqual([]);
  const statements = stub.read.mock.calls.map(([s]) => s.join(" ")).join("\n");
  expect(statements).not.toMatch(
    /crm_task|crm_proposal|asaas_charge|commerce_contract|project_milestone|wa_campaign_job|customer_portal_request|prospect_company|from booking/,
  );
});
test("sem SLA o gestor não presume atraso nem age sobre conversas já respondidas", async () => {
  stub.cycles.mockResolvedValue([
    { id: "resolved", since: null, unassigned: true },
    {
      id: "pending",
      since: new Date().toISOString(),
      channel: "whatsapp",
      unassigned: true,
    },
  ]);
  expect(await diagnose("org", "owner")).toMatchObject([
    {
      manager: "support",
      source: "pending",
      action: "assign",
      target: "owner",
      severity: 2,
    },
  ]);
});
test("cria tarefa por SLA vencido e alerta de direção apenas quando houver riscos em mais de uma área", async () => {
  stub.sla.mockResolvedValue({ ...defaultSlaSettings, businessHours: false });
  stub.cycles.mockResolvedValue([
    {
      id: "waiting",
      since: new Date(Date.now() - 86400000 * 2).toISOString(),
      channel: "whatsapp",
      teams: [],
      unassigned: false,
    },
  ]);
  const one = await diagnose("org", "owner");
  expect(one.map((f) => f.code)).toEqual(["sla"]);
  stub.read
    .mockResolvedValueOnce([{ id: "owner" }])
    .mockResolvedValueOnce([{ module: "tasks" }])
    .mockResolvedValueOnce([{ id: "task", priority: 3, name: "Revisar" }]);
  const two = await diagnose("org", "owner");
  expect(two.find((f) => f.manager === "director")).toMatchObject({
    action: "review",
    severity: 3,
  });
});

test("objetivo admite segmento, acentos, plural e localização explícita", () => {
  const result = { terms: ["clinica"], city: "porto alegre" };
  expect(prospectGoal("Prospectar clínicas em Porto Alegre")).toEqual(result);
  expect(prospectGoal("Segmento: Clínicas; Cidade: Porto Alegre")).toEqual(
    result,
  );
  expect(prospectGoal("Buscar novos clientes")).toEqual({
    city: "",
    terms: [],
  });
});
