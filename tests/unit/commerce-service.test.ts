// COMMERCE_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/commerce-service.test.ts
// Lê apenas a estrutura do CRM local. Todas as escritas usam um PostgreSQL descartável.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  acceptContract,
  requestPlan,
  portalCommerce,
} from "@/server/commerce/service";
import { prepararRenovacoes } from "@/server/commerce/renew";
import { generateContractPdf, contractFile } from "@/server/commerce/pdf";
import { manage, searchClients } from "@/server/commerce/actions";
import { adminData } from "@/server/commerce/admin";
import {
  addMonths,
  emptyPlan,
  minimumTotal,
  planSchema,
  fillModel,
  variables,
} from "@/lib/commerce";
vi.mock("@/lib/auth/session", () => ({
  getSessionOrNull: async () => ({ userId: "u", organizationId: "org" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/clientfence/service", () => ({
  config: async () => ({ enabled: true }),
  binding: async () => ({ clientId: 2 }),
  service: async () => ({
    records: async () => ({ items: [{ id: 5, title: "Pedido" }], pages: 1 }),
  }),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/rate-limit", () => ({ clientIp: () => "127.0.0.1" }));
vi.mock("@/server/commerce-access", () => ({
  commerceEnabled: async () => true,
  commerceAdmin: () => true,
}));
vi.mock("@/server/branding", () => ({
  getBranding: async () => ({ name: "Teste" }),
}));
vi.mock("@/server/contact-profile", () => ({
  readContactProfile: async () => ({
    contact: { name: "Cliente" },
    profile: {},
  }),
}));
vi.mock("@/server/proposals/issuer", () => ({ readIssuer: async () => null }));
vi.mock("@/server/asaas/types", () => ({ todayInBrazil: () => "2027-02-01" }));
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", () => ({ getSql: () => db }));

it("calcula permanência, anos bissextos e limites de cada plano", () => {
  expect(
    minimumTotal(
      { ...emptyPlan, price: 200, trialDays: 31, minimum: 3 },
      "2027-01-01",
    ),
  ).toBe(400);
  expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
  expect(addMonths("2024-02-29", 12)).toBe("2025-02-28");
  expect(
    minimumTotal({
      ...emptyPlan,
      price: 100,
      setup: 50,
      minimum: 4,
      cycle: "quarterly",
    }),
  ).toBe(250);
  expect(
    minimumTotal({
      ...emptyPlan,
      price: 100,
      setup: 50,
      minimum: 4,
      cycle: "once",
    }),
  ).toBe(150);
  expect(
    planSchema.safeParse({
      ...emptyPlan,
      name: "A",
      price: 10,
      term: 3,
      minimum: 4,
    }).success,
  ).toBe(false);
});
it("rejeita variável ausente, inválida ou vazia", () => {
  const data = Object.fromEntries(variables.map((k) => [k, ""])) as Record<
    (typeof variables)[number],
    string
  >;
  expect(() => fillModel("{{cliente.nome}}", data)).toThrow();
  expect(() => fillModel("{{desconhecida}}", data)).toThrow();
  expect(() => fillModel("{{cliente", data)).toThrow();
  data["cliente.nome"] = "João";
  expect(fillModel("Olá, {{cliente.nome}}!", data)).toBe("Olá, João!");
});
it("gera PDF multipágina com acentos e textos longos", async () => {
  const pdf = await PDFDocument.load(
    await generateContractPdf("1", "João 🥇".repeat(900), "hash", "Ativo"),
  );
  expect(pdf.getPageCount()).toBeGreaterThan(1);
});

it.runIf(process.env.COMMERCE_TEST_POSTGRES === "1")(
  "garante aceite único, isolamento e renovação sem recobrar implantação",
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

      if (!(await db`select to_regclass('commerce_plan') ok`)[0]?.ok)
        await db.unsafe(readFileSync("drizzle/0183_commerce.sql", "utf8"));
      await db`insert into organization(id,name) values ('org','Demo'),('other','Outra')`;
      await db`insert into contact(id,organization_id,wa_identity,name) values ('p','org','5511000000000','Teste')`;
      const [record] =
        await db`insert into customer_portal_member(organization_id,contact_id,email,role) values ('org','p','teste@example.invalid','manager') returning id`;
      const member = {
        org: "org",
        contactId: "p",
        role: "manager" as const,
        name: "Teste",
        id: String(record!.id),
        email: "teste@example.invalid",
      };
      const plan = {
        ...emptyPlan,
        name: "Plano",
        price: 100,
        setup: 25,
        mode: "direct",
        autoRenew: true,
        term: 1,
      };
      await db`insert into commerce_plan(id,organization_id,data,published) values ('plan','org',${JSON.stringify(plan)}::text::jsonb,true)`;
      const id1 = await requestPlan(member, "plan");
      expect(await requestPlan(member, "plan")).toBe(id1);
      const c = (await portalCommerce(member)).contracts[0]!;
      const signature = {
        signerName: "  João   D’Ávila ",
        terms: true,
        commitment: true,
      };
      expect(c.signerName).toBeNull();
      expect(c.body).toContain("Cliente");
      expect(
        (await portalCommerce({ ...member, org: "other" })).contracts,
      ).toEqual([]);
      await expect(
        acceptContract(
          { ...member, role: "finance" },
          id1,
          c.body_hash,
          signature,
        ),
      ).rejects.toThrow();
      await expect(
        acceptContract(member, id1, "wrong", signature),
      ).rejects.toThrow();
      for (const invalid of [
        { signerName: " " },
        { signerName: "João" },
        { signerName: "Cliente 42" },
        { terms: false },
        { commitment: false },
      ]) {
        await expect(
          acceptContract(member, id1, c.body_hash, {
            ...signature,
            ...invalid,
          }),
        ).rejects.toThrow();
      }
      await expect(
        acceptContract(
          { ...member, contactId: "other" },
          id1,
          c.body_hash,
          signature,
        ),
      ).rejects.toThrow();
      await acceptContract(member, id1, c.body_hash, signature);
      const signed = (await portalCommerce(member)).contracts[0]!;
      expect(signed.signerName).toBe("João D’Ávila");
      expect(signed).not.toHaveProperty("evidence");
      expect(signed.state).toBe("accepted");
      await expect(
        acceptContract(member, id1, c.body_hash, signature),
      ).rejects.toThrow();
      await expect(
        db`update commerce_contract set body='invalid'`,
      ).rejects.toThrow();
      expect((await contractFile("org", id1, "other")).status).toBe(404);
      expect((await contractFile("org", id1, "p")).status).toBe(200);
      await db`update commerce_contract set state='active'`;
      await Promise.all([prepararRenovacoes("org"), prepararRenovacoes("org")]);
      const rows = (await adminData("org", true)).contracts;
      expect(rows).toHaveLength(2);
      expect(rows.find((r) => r.is_renewal)?.snapshot.setup).toBe(0);
      expect(
        rows.find((r) => r.id === id1)?.history.map((h) => h.state),
      ).toEqual(["pending", "accepted", "active"]);

      expect(await searchClients("Teste")).toHaveLength(1);
      expect(
        await manage({
          kind: "model",
          name: "Demo",
          body: "Plano para {{cliente.nome}}",
        }),
      ).toBeNull();
      const model = (await adminData("org", false)).models[0]!;
      expect(
        await manage({
          kind: "plan",
          published: true,
          data: {
            ...emptyPlan,
            mode: "quote",
            name: "Teste",
            templateId: model.id,
          },
        }),
      ).toBeNull();
      const custom = (await adminData("org", false)).plans.find(
        (r) => r.data.name === "Teste",
      )!;
      const approval = await requestPlan(member, custom.id);
      const op = {
        kind: "issue" as const,
        planId: custom.id,
        start: "2027-02-01",
        contactId: "p",
        price: 2400,
      };
      expect(await manage({ ...op, approval })).toBeNull();
      const contract = (await portalCommerce(member)).contracts.find(
        (r) => r.id === approval,
      )!;
      expect(contract.body).toContain("Plano para Cliente");
      expect(contract.snapshot.price).toBe(2400);
      expect(
        await manage({ kind: "change", id: approval, state: "active" }),
      ).toBeTruthy();
      await acceptContract(member, approval, contract.body_hash, signature);
      expect(
        await manage({ kind: "change", id: approval, state: "active" }),
      ).toBeNull();
      expect(await manage({ ...op, parent: approval })).toBeNull();
      expect(await manage({ ...op, external: "6" })).toBeTruthy();
      expect(await manage({ ...op, external: "5" })).toBeNull();
      expect(await manage({ ...op, external: "5" })).toBeTruthy();
      expect(
        await manage({ kind: "change", id: approval, state: "ended" }),
      ).toBeNull();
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
