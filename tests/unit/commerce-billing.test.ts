// COMMERCE_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/commerce-billing.test.ts
// Lê apenas a estrutura do CRM local. Todas as escritas usam um PostgreSQL descartável.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { expect, it, vi } from "vitest";
const calls = vi.hoisted(() => vi.fn());
vi.mock("@/server/asaas/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/asaas/client")>()),
  requestAsaas: calls,
}));
vi.mock("@/server/asaas/charges", () => ({
  ensureCustomer: async () => "cus_demo",
}));
vi.mock("@/server/asaas/profile", () => ({
  readProfile: async () => ({ name: "Exemplo" }),
}));
vi.mock("@/server/asaas/access", () => ({ asaasEnabled: () => true }));
vi.mock("@/server/asaas/subscriptions", async (orig) => ({
  ...(await orig<typeof import("@/server/asaas/subscriptions")>()),
  activeAccess: async () => ({}),
}));
vi.mock("@/server/inbox/lead-activity", () => ({
  createLeadForContact: async () => null,
}));
vi.mock("@/server/commerce/renew", () => ({
  prepararRenovacoes: async () => {},
}));
vi.mock("@/server/fiscal/service", () => ({
  settings: async () => ({ environment: "production" }),
  paidInvoice: vi.fn(),
}));
import { paidInvoice } from "@/server/fiscal/service";
import { emptyPlan } from "@/lib/commerce";
import {
  bill,
  listBills,
  applyPayments,
  parts,
  stopRecurring,
} from "@/server/commerce/billing";
import { jobs } from "@/server/commerce/automation";
import { portalOffers } from "@/server/commerce/ai";
import { todayInBrazil } from "@/server/asaas/types";
const plan = {
  ...emptyPlan,
  name: "Plano de teste",
  price: 5000,
  setup: 2000,
  automatic: true,
  createTask: true,
  fiscalRule: "payment" as const,
};
it("respeita período de teste e vigência exclusiva", () => {
  expect(
    parts(
      { ...plan, trialDays: 2 },
      "2028-02-28",
      "2028-04-01",
      "2028-02-28",
    )[1]?.due,
  ).toBe("2028-03-01");
  expect(() => parts(plan, "2028-02-28", "2028-04-01", "2028-04-01")).toThrow();
});

vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    APP_BASE_URL: "http://127.0.0.1:3220",
    ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
  }),
}));
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", async (orig) => ({
  ...(await orig<typeof import("@/lib/db")>()),
  getSql: () => db,
  getDb: () => drizzle(db),
}));

it.runIf(process.env.COMMERCE_TEST_POSTGRES === "1")(
  "valida cobrança, ativação e lembretes no Postgres local isolado",
  async () => {
    const docker = (...args: string[]) =>
      execFileSync("docker", args, {
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      }).trim();
    const schema = docker(
      "exec",
      "wordpane-crm-local-postgres-1",
      "pg_dump",
      "-U",
      "postgres",
      "--schema-only",
      "--no-owner",
      "--no-privileges",
      "wordpane",
    );
    const password = randomBytes(32).toString("hex");
    const id = docker(
      "run",
      "--rm",
      "--pull=never",
      "-d",
      "-e",
      "POSTGRES_PASSWORD=" + password,
      "--tmpfs",
      "/var/lib/postgresql/data",
      "-p",
      "127.0.0.1::5432",
      "postgres:16-alpine",
    );
    try {
      for (let n = 0; n < 50; n++) {
        if (
          docker(
            "exec",
            id,
            "sh",
            "-c",
            "pg_isready -h 127.0.0.1 -U postgres || true",
          ).includes("accepting connections")
        )
          break;
        await wait(250);
      }
      execFileSync(
        "docker",
        [
          "exec",
          "-i",
          id,
          "psql",
          "-q",
          "-v",
          "ON_ERROR_STOP=1",
          "-U",
          "postgres",
        ],
        {
          input:
            schema.replace("'search_path', ''", "'search_path', 'public'") +
            "\n",
        },
      );
      const port = Number(docker("port", id, "5432/tcp").split(":")[1]);
      expect(port).toBeGreaterThan(0);
      db = postgres({
        host: "127.0.0.1",
        port,
        user: "postgres",
        database: "postgres",
        password,
      });
      for (const [table, tag] of [
        ["commerce_contract", "0183_commerce"],
        ["fiscal_invoice", "0184_fiscal"],
        ["commerce_order", "0185_commerce_billing"],
        ["fiscal_signer", "0263_nfse_nacional"],
      ] as const) {
        if (!(await db`select to_regclass(${table}) as name`)[0]?.name)
          await db.unsafe(readFileSync("drizzle/" + tag + ".sql", "utf8"));
      }
      await db`insert into organization(id,name) values ('org','Demo'),('other','Outra')`;
      await db`insert into "user"(id,email,name) values ('u','pwa@example.invalid','PWA')`;
      await db`insert into member(id,organization_id,user_id,role) values ('m','org','u','owner')`;
      await db`insert into "session"(id,token,user_id,active_organization_id,expires_at) values ('s','fake','u','org',now()+interval '1 day')`;
      await db`insert into contact(id,organization_id,wa_identity,name) values ('p','org','5511000000000','Teste')`;
      await db`insert into conversation(id,organization_id,contact_id) values ('c','org','p')`;
      const today = todayInBrazil();
      await db`insert into settings_module(organization_id,module) select 'org',unnest(array['commerce','customer_portal','tasks','fiscal'])`;
      await db`insert into commerce_plan(id,organization_id,data,published) values('plan','org',${JSON.stringify(plan)}::text::jsonb,true)`;
      expect(await portalOffers("org", "c")).toContain("Plano de teste");
      expect(await portalOffers("other", "c")).toBe("");
      await db`insert into commerce_contract(id,organization_id,contact_id,plan_id,state,starts_on,ends_on,minimum_until,body,body_hash,snapshot) select 'c','org','p',id,'pending',${today}::date,${today}::date+30,${today}::date,'body','hash',data from commerce_plan where id='plan'`;
      await expect(bill("org", "c", "production", true)).rejects.toThrow();
      expect(calls).not.toHaveBeenCalled();
      await db`update commerce_contract set state='accepted',accepted_at=now(),evidence='{}' where id='c'`;
      const payment = {
        id: "pay",
        customer: "cus_demo",
        status: "CONFIRMED",
        value: 50,
        billingType: "PIX",
        dueDate: today,
        paymentDate: today,
        clientPaymentDate: "2021-01-04",
        externalReference: null,
      };
      const sent: Record<string, unknown>[] = [];
      calls.mockImplementation(async (_a, path, _s, body) => {
        if (body) {
          sent.push(body);
          return {
            ...payment,
            ...body,
            id: path === "/payments" ? "setup" : "sub",
          };
        }
        if (path === "/subscriptions/sub/payments?limit=100&offset=0")
          return { hasMore: false, data: [payment] };
        throw new Error("caminho inesperado " + path);
      });
      await Promise.all([
        bill("org", "c", "production", true),
        bill("org", "c", "production", true),
      ]);
      await bill("org", "c", "production", true);
      expect(sent).toHaveLength(2);
      expect((await db`select (first_paid_at at time zone 'America/Sao_Paulo')::date::text as paid
        from commerce_bill where payment_id='pay' and organization_id='org'`)[0]?.paid).toBe("2021-01-04");
      expect(sent[1]).toMatchObject({ cycle: "MONTHLY", value: 50 });
      expect(await listBills("org", "p")).toHaveLength(2);
      expect(await listBills("org", "outro")).toHaveLength(0);
      expect(await listBills("other", "p")).toHaveLength(0);
      await db`update commerce_bill set status='PENDING' where payment_id='setup'`;
      await applyPayments("org");
      expect(
        (await db`select state from commerce_contract where id='c'`)[0]?.state,
      ).toBe("accepted");
      await db`update commerce_bill set status='CONFIRMED' where payment_id='setup'`;
      await applyPayments("org");
      expect(paidInvoice).toHaveBeenCalledWith(
        "org",
        expect.objectContaining({ paymentId: "pay", amount: 5000 }),
      );
      expect(
        (await db`select state from commerce_contract where id='c'`)[0]?.state,
      ).toBe("active");
      await db`insert into commerce_rules(organization_id,reminders) values('org',array[30])`;
      await jobs("org");
      await jobs("org");
      expect(
        await db`select id from crm_task where organization_id='org'`,
      ).toHaveLength(2);
      await expect(
        db`update commerce_contract set body='other' where id='c'`,
      ).rejects.toThrow();
      await db`insert into commerce_contract(id,organization_id,contact_id,plan_id,state,starts_on,ends_on,minimum_until,body,body_hash,snapshot,accepted_at,evidence) select 'd','org','p',id,'accepted',${today}::date,${today}::date+30,${today}::date,'body','hash',data,now(),'{}' from commerce_plan where id='plan'`;
      calls.mockRejectedValueOnce(new Error("interrupção"));
      await expect(bill("org", "d", "production", true)).rejects.toThrow();
      const n = calls.mock.calls.length;
      await bill("org", "d", "production", true);
      expect(calls.mock.calls.length).toBe(n);
      await expect(stopRecurring("org", "c", "production")).rejects.toThrow();
      await db`update commerce_contract set state='cancelled' where id='c'`;
      calls
        .mockResolvedValueOnce({ ...sent[1], id: "sub" })
        .mockResolvedValueOnce({ id: "sub", deleted: true });
      await stopRecurring("org", "c", "production");
      expect(
        (
          await db`select state from commerce_order where recurring and contract_id='c'`
        )[0]?.state,
      ).toBe("closed");
      await expect(stopRecurring("org", "c", "production")).rejects.toThrow();
    } finally {
      vi.unstubAllEnvs();
      try {
        await db?.end({ timeout: 1 });
      } finally {
        docker("rm", "-f", id);
      }
    }
  },
  45000,
);
