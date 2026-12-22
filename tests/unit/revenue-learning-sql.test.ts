import { execFileSync } from "node:child_process";
import { expect, it, vi } from "vitest";
import { revenueLearning } from "@/server/intelligence/revenue-learning";
const { sql } = vi.hoisted(() => ({ sql: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: () => "America/Sao_Paulo",
  resolvePeriod: () => ({
    start: new Date("2020-02-01T00:00:00Z"),
    previousStart: new Date("2020-01-01T00:00:00Z"),
    end: new Date("2020-03-01T00:00:00Z"),
    dto: { to: "2020-02-29" },
  }),
}));
vi.mock("@/server/marketing/analytics/queries", () => ({
  getMarketingReport: () => ({ totals: { spend: 10 }, campaigns: [] }),
}));
vi.mock("@/server/ai/team-store", () => ({
  published: () => ({ config: { agents: [] }, revision: 1 }),
}));

// Real PostgreSQL column types, no access to persisted records. Opt in with CRM_REVENUE_SQL=1.
it.skipIf(process.env.CRM_REVENUE_SQL !== "1")(
  "valida atribuição, isolamento, cobranças e custos em PostgreSQL local",
  async () => {
    const org = { organization_id: "test" };
    const lead = { ...org, stage_id: "stage", created_at: "2020-02-03 16:00" };
    const contact = { ...org, channel: "whatsapp", wa_identity: "wa" };
    const conversation = { ...org, is_test: false, crm_confidential: false };
    const payment = {
      ...org,
      lead_id: "a",
      conversation_id: "ca",
      created_at: "2020-02-04",
      payment_confirmed_at: "2020-02-07",
      amount_cents: 2000,
      payment_status: "RECEIVED",
      environment: "production",
      create_state: "ready",
    };
    const turn = {
      ...org,
      conversation_id: "ca",
      agent: "a",
      state: "sent",
      sent_at: "2020-02-06",
      result: { action: "offer" },
    };
    const usage = { ...org, cost: 1, created_at: "2020-02-10" };
    const tables = {
      lead: [
        { ...lead, id: "a", contact_id: "a" },
        { ...lead, id: "b", contact_id: "b" },
        { ...lead, id: "c", contact_id: "c" },
      ],
      contact: ["a", "b", "c"].map((id) => ({ ...contact, id })),
      pipeline_stage: [{ ...org, id: "stage", kind: "won" }],
      conversation: [
        { ...conversation, id: "ca", contact_id: "a" },
        { ...conversation, id: "cb", contact_id: "b", is_test: true },
        { ...conversation, id: "cc", contact_id: "c", crm_confidential: true },
      ],
      asaas_charge: [
        payment,
        payment,
        { ...payment, environment: "sandbox" },
        { ...payment, payment_status: "REFUNDED" },
        { ...payment, organization_id: "other" },
      ],
      agent_turn: [
        turn,
        { ...turn, agent: "late", sent_at: "2020-02-08" },
        {
          ...turn,
          agent: "other",
          organization_id: "other",
          sent_at: "2020-02-06 12:00",
        },
      ],
      lead_stage_event: [],
      agent_usage_history: [usage, { ...usage, organization_id: "other" }],
    };
    const ctes = Object.entries(tables)
      .map(
        ([name, rows]) =>
          name +
          " as (select * from json_populate_recordset(null::public." +
          name +
          ",'" +
          JSON.stringify(rows) +
          "'))",
      )
      .join(",");
    sql.mockImplementation(
      (parts: TemplateStringsArray, ...params: string[]) => {
        const query = parts
          .map((p, n) => p + (n < params.length ? "'" + params[n] + "'" : ""))
          .join("");
        const input =
          "begin read only; with " +
          ctes +
          ", result as (" +
          query +
          ") select json_agg(result) from result; rollback;";
        return JSON.parse(
          execFileSync(
            "docker",
            [
              "exec",
              "-i",
              "wordpane-crm-local-postgres-1",
              "psql",
              "-U",
              "postgres",
              "wordpane",
              "-XqAt",
              "-v",
              "ON_ERROR_STOP=1",
            ],
            { input, encoding: "utf8" },
          ),
        );
      },
    );
    const report = await revenueLearning("test");
    expect(report.current).toEqual({
      leads: 1,
      won: 1,
      paid: 40,
      payers: 1,
      assisted: 1,
      assistedPaid: 40,
    });
    expect(report.balance).toBe(29);
    expect(
      report.groups.find((g) => g.dimension === "agent")?.items[0]?.key,
    ).toBe("a");
  },
);
