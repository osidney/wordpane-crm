import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { it, expect, vi } from "vitest";
import {
  saveSettings,
  receivedCharges,
  fiscalDocument,
  paidInvoice,
  portalInvoices,
  operate,
  syncFiscal,
} from "@/server/fiscal/service";
import type { Config } from "@/server/fiscal/provider";

let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }),
}));
vi.mock("@/server/commerce-access", () => ({
  commerceEnabled: async () => true,
  fiscalEnabled: async (org: string) => org !== "disabled",
}));
vi.mock("@/server/asaas/access", () => ({
  asaasEnabled: () => true,
  credentials: async () => ({ key: "fake" }),
}));
vi.mock("@/server/asaas/profile", () => ({
  checkContact: async () => {},
  readProfile: async () => null,
}));

it.runIf(process.env.FISCAL_TEST_POSTGRES === "1")(
  "NFS-e no Postgres descartável, sem emissor externo",
  async () => {
    const docker = (...args: string[]) =>
      execFileSync("docker", args, { encoding: "utf8" }).trim();
    const password = randomUUID();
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
      db = postgres({
        host: "127.0.0.1",
        port: Number(docker("port", id, "5432/tcp").split(":")[1]),
        password,
        username: "postgres",
        database: "postgres",
      });
      await db.unsafe(
        "create table organization(id text primary key); create table contact(id text primary key); insert into organization values('a'),('b'); insert into contact values('c');",
      );
      await db.unsafe(readFileSync("drizzle/0184_fiscal.sql", "utf8"));
      await db.unsafe(`
      alter table contact add organization_id text default 'a',add name text default 'Teste', add archived_at timestamp;
      create table conversation(id text,organization_id text,contact_id text,is_test boolean);
      create table asaas_charge(id text,organization_id text,conversation_id text,description text,amount_cents int,provider_id text,environment text,due_date text,create_state text,payment_status text);
      create table commerce_contract(id text,organization_id text,contact_id text,state text,snapshot jsonb,unique(organization_id,id));
      insert into commerce_contract values('ct','a','c','active','{"name":"Mensalidade","fiscalRule":"manual","fiscalProvider":"asaas"}');
      `);
      await db.unsafe(
        readFileSync("drizzle/0185_commerce_billing.sql", "utf8"),
      );
      await db.unsafe(`insert into commerce_order(id,organization_id,contract_id,environment,part,recurring,amount,due,state)
      values('o','a','ct','production','service',true,9000,current_date,'ready');
      insert into commerce_bill(organization_id,environment,order_id,payment_id,amount,due,status) select 'a','production','o','pay_'||n,9000,current_date,'RECEIVED' from generate_series(1,3) n;
      `);
      expect(await receivedCharges("b", "production")).toEqual([]);
      expect(await receivedCharges("a", "sandbox")).toEqual([]);
      expect(
        (await receivedCharges("a", "production", "contract:pay_1"))[0],
      ).toMatchObject({ contactId: "c", contractId: "ct", paymentId: "pay_1" });
      vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
      const fn = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ status: "SCHEDULED", id: "inv_1" }),
        )
        .mockResolvedValueOnce(
          Response.json({
            status: "AUTHORIZED",
            id: "inv_1",
            number: "1234",
            pdfUrl: "https://example.test/nota.pdf",
          }),
        )
        .mockRejectedValueOnce(new Error("timeout"))
        .mockResolvedValueOnce(
          Response.json({ status: "CANCELED", id: "inv_1" }),
        );
      vi.stubGlobal("fetch", fn);
      const cfg: Config = {
        environment: "production",
        provider: "asaas",
        automatic: true,
        code: "010700",
        service: "Consultoria",
        useId: false,
        taxes: { iss: 2, retainIss: false },
      };
      await saveSettings(
        "a",
        { ...cfg, provider: "notaas" },
        "token-inventado",
      );
      expect(
        JSON.stringify(await db`select * from fiscal_preferences`),
      ).not.toContain("token-inventado");
      await saveSettings("a", cfg, "");
      const input = {
        environment: "production" as const,
        paymentId: "pay_1",
        contractId: "ct",
        contactId: "c",
        amount: 9000,
        description: "Mensalidade",
        asaasId: "pay_1",
      };
      await paidInvoice("disabled", input);
      await paidInvoice("a", { ...input, environment: "sandbox" });
      expect(fn).not.toHaveBeenCalled();
      await Promise.all([paidInvoice("a", input), paidInvoice("a", input)]);
      await paidInvoice("a", { ...input, paymentId: "outro" });
      expect(fn).toHaveBeenCalledTimes(1);
      expect(await portalInvoices("a", "c")).toEqual([]);
      await db`update fiscal_invoice set updated_at=now()-interval '3 minutes'`;
      await syncFiscal("a");
      const [row] = await portalInvoices("a", "c");
      expect(row).toMatchObject({
        status: "Autorizada",
        number: "1234",
        amount: 9000,
        pdf: "https://example.test/nota.pdf",
      });
      expect(await portalInvoices("a", "outro")).toEqual([]);
      expect(await portalInvoices("b", "c")).toEqual([]);
      await expect(
        operate("b", row!.id, "cancel", "Motivo de exemplo"),
      ).rejects.toThrow();
      const another = { ...input, paymentId: "pay_2", asaasId: "pay_2" };
      await expect(paidInvoice("a", another)).rejects.toThrow(
        /Sem confirmação/,
      );
      await paidInvoice("a", another);
      expect(fn).toHaveBeenCalledTimes(3);
      expect(
        (
          await db`select state from fiscal_invoice where payment_ref='pay_2'`
        )[0]?.state,
      ).toBe("unknown");
      await operate("a", row!.id, "cancel", "Motivo de exemplo");
      expect((await portalInvoices("a", "c"))[0]?.status).toBe("Cancelada");
      await paidInvoice("a", {
        ...input,
        paymentId: "pay_3",
        asaasId: "pay_3",
        review: true,
      });
      expect(fn).toHaveBeenCalledTimes(4);
      expect(await receivedCharges("a", "production")).toEqual([]);
      await db`update commerce_bill set status='REFUNDED' where payment_id='pay_3'`;
      const [review] =
        await db`select id from fiscal_invoice where payment_ref='pay_3'`;
      await expect(operate("a", review!.id, "issue")).rejects.toThrow(
        /Pagamento indisponível/,
      );
      await db`update fiscal_invoice set provider='notaas',config=jsonb_set(config,'{provider}','"notaas"'),state='issued',remote_id='inv_3' where payment_ref='pay_3'`;
      const query = new URLSearchParams({ id: review!.id, format: "xml" });
      expect((await fiscalDocument("a", query, "outro")).status).toBe(404);
      expect((await fiscalDocument("b", query, "c")).status).toBe(404);
      expect(fn).toHaveBeenCalledTimes(4);
      fn.mockResolvedValueOnce(
        new Response("<nfse/>", {
          headers: { "Content-Type": "application/xml" },
        }),
      );
      expect(await (await fiscalDocument("a", query, "c")).text()).toBe(
        "<nfse/>",
      );
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      await db?.end();
      docker("rm", "-f", id);
    }
  },
  60000,
);
