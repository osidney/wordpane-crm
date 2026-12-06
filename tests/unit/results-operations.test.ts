import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import type { FinanceRow } from "@/lib/finance-ledger";
import { resolvePeriod } from "@/server/analytics/period";
import { resultsFinance, resultsTasks } from "@/server/analytics/results-operations";

const mocks = vi.hoisted(() => ({
  modules: new Set<string>(),
  connection: vi.fn(),
  ledger: vi.fn(),
  taskQuery: vi.fn(),
}));

vi.mock("@/lib/auth/crm-access", () => ({
  canUseModule: (_session: SessionContext, module: string) => mocks.modules.has(module),
}));
vi.mock("@/server/asaas/access", () => ({
  asaasEnabled: () => true,
  connection: mocks.connection,
}));
vi.mock("@/server/asaas/finance", () => ({ financeLedger: mocks.ledger }));
vi.mock("@/server/tasks/access", () => ({ tasksEnabled: () => Promise.resolve(true) }));
vi.mock("@/server/access/scope", () => ({ taskVisibility: () => undefined }));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.taskQuery }));

const session = { organizationId: "org", userId: "user" } as SessionContext;
const period = resolvePeriod({
  from: "2026-03-01",
  to: "2026-03-14",
  timezone: "America/Sao_Paulo",
});

function charge(id: string, due: string, state: FinanceRow["state"], cents: number): FinanceRow {
  return {
    id, due, state, cents, title: id, name: "Cliente",
    kind: "Avulsa", origin: "CRM", invoice: null, lead: null, subscription: null,
  };
}

beforeEach(() => {
  mocks.modules.clear();
  mocks.connection.mockReset();
  mocks.ledger.mockReset();
  mocks.taskQuery.mockReset();
});

describe("Resultados operacionais", () => {
  it("aplica permissões de módulo antes de consultar o Asaas ou tarefas", async () => {
    mocks.modules.add("results");

    await expect(resultsFinance(session, period)).resolves.toBeNull();
    await expect(resultsTasks(session, period)).resolves.toBeNull();
    expect(mocks.connection).not.toHaveBeenCalled();
    expect(mocks.taskQuery).not.toHaveBeenCalled();
  });

  it("organiza valores pelo vencimento e mede atrasos atuais fora do recorte", async () => {
    mocks.modules.add("results");
    mocks.modules.add("finance");
    mocks.connection.mockResolvedValue({});
    mocks.ledger.mockResolvedValue({
      today: "2026-03-14",
      environment: "sandbox",
      simulated: true,
      failures: [],
      rows: [
        charge("legada", "2026-01-31", "overdue", 8000),
        charge("anterior", "2026-02-28", "received", 4000),
        charge("primeira-semana", "2026-03-01", "overdue", 5000),
        charge("segunda-semana", "2026-03-14", "confirmed", 6000),
        charge("cancelada", "2026-03-14", "cancelled", 9999),
      ],
    });

    const report = await resultsFinance(session, period);
    expect(report).toMatchObject({
      environment: "sandbox",
      simulated: true,
      previous: { received: 4000 },
      current: { overdue: 5000, confirmed: 6000 },
      series: [
        { bucket: "2026-03-01", overdue: 5000 },
        { bucket: "2026-03-08", confirmed: 6000 },
      ],
      aging: [
        { cents: 0, count: 0 },
        { cents: 5000, count: 1 },
        { cents: 8000, count: 1 },
      ],
      totalRecords: 2,
    });
  });

  it("separa criação e conclusão pelo fuso da organização e calcula pontualidade", async () => {
    mocks.modules.add("results");
    mocks.modules.add("tasks");
    mocks.taskQuery.mockResolvedValue([{
      id: "resolvida",
      title: "Resolvida",
      status: "done",
      created: "2026-03-01T01:15:00Z",
      due: "2026-03-01T14:00:00Z",
      completed: "2026-03-01T12:00:00Z",
    }]);

    const report = await resultsTasks(session, period);

    expect(report).toMatchObject({
      previous: { created: 1, completed: 0 },
      current: { created: 0, completed: 1, onTime: 1, withDeadline: 1 },
      series: [{ bucket: "2026-03-01", completed: 1 }, { bucket: "2026-03-08", completed: 0 }],
    });
  });
});
