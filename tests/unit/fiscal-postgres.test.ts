import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { it, expect, vi } from "vitest";
import {
  draft,
  settings,
  saveSettings,
  receivedCharges,
  fiscalDocument,
  paidInvoice,
  portalInvoices,
  operate,
  syncFiscal,
} from "@/server/fiscal/service";
import type { Config } from "@/server/fiscal/provider";

import {
  removeCertificate,
  saveNational,
} from "@/server/fiscal/national-settings";
import { reviseDraft } from "@/server/fiscal/drafts";
import * as sefin from "@/server/fiscal/sefin";
import { sealA1 } from "@/server/fiscal/a1";
import { documentHash } from "@/server/inter/identity";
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
  readProfile: async () => ({
    cpfCnpj: "52998224725",
    name: "Nome teste",
    province: "Centro",
    city: "São Paulo",
    state: "SP",
    postalCode: "01001000",
    address: "Praça da Sé",
    addressNumber: "1",
  }),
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
      create table settings_module(organization_id text,module text); insert into settings_module values('a','fiscal');
      create table conversation(id text,organization_id text,contact_id text,is_test boolean);
      create table asaas_charge(id text,organization_id text,conversation_id text,description text,amount_cents int,provider_id text,environment text,due_date text,create_state text,payment_status text);
      create table commerce_contract(id text,organization_id text,contact_id text,state text,snapshot jsonb,unique(organization_id,id));
      insert into commerce_contract values('ct','a','c','active','{"name":"Mensalidade","fiscalRule":"manual","fiscalProvider":"asaas"}');
      `);
      await db.unsafe(
        readFileSync("drizzle/0185_commerce_billing.sql", "utf8"),
      );
      await db.unsafe(readFileSync("drizzle/0263_nfse_nacional.sql", "utf8"));
      await db.unsafe(readFileSync("drizzle/0265_inter_charges.sql", "utf8"));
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
      await testNational();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      await db?.end();
      docker("rm", "-f", id);
    }
  },
  60000,
);

async function testNational() {
  const actor = "admin-id";
  const national = {
    cnpj: "11222333000181",
    municipality: "3550308",
    series: "00001",
    regime: "mei" as const,
  };
  const cfg: Config = {
    environment: "sandbox",
    provider: "nacional",
    national,
    code: "010701",
    service: "Suporte",
    taxes: {},
    automatic: false,
    useId: false,
  };
  const live: Config = { ...cfg, environment: "production", automatic: true };
  const form = new FormData();
  form.set("confirm", "on");
  const [issue, status, cancel] = [
    vi.spyOn(sefin, "issueSefin"),
    vi.spyOn(sefin, "querySefin"),
    vi.spyOn(sefin, "cancelSefin"),
  ];
  const request = {
    environment: cfg.environment,
    contactId: "c",
    paymentId: "manual:test",
    description: "Suporte",
    amount: 5000,
  };
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  await saveNational("a", cfg, form, actor);
  const demo = (await draft("a", request, cfg, actor))!;
  await operate("a", demo.id, "verify", undefined, actor);
  await expect(
    operate("a", demo.id, "issue", undefined, actor),
  ).rejects.toThrow(/simulador/);
  await expect(saveNational("a", live, form, actor)).rejects.toThrow(
    /simulador/,
  );
  expect(issue).not.toHaveBeenCalled();
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  await expect(saveNational("a", cfg, form, actor)).rejects.toThrow(/A1/);
  const a1 = {
    cnpj: national.cnpj,
    key: "synthetic-key",
    cert: "synthetic-cert",
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    fingerprint: "test",
  };
  const s = sealA1("a", a1);
  await db`insert into fiscal_signer(organization_id,cnpj,credential_cipher,credential_iv,credential_tag,expires_at,fingerprint)
    values('a',${a1.cnpj},${s.cipher},${s.iv},${s.tag},${a1.expiresAt},${a1.fingerprint})`;
  await saveNational("a", cfg, form, actor);
  await expect(saveNational("a", live, form, actor)).rejects.toThrow(
    /homologação/,
  );
  await expect(
    saveSettings("a", { ...cfg, provider: "notaas" }, "key"),
  ).rejects.toThrow(/proprietário/);
  const key = (num: string) =>
    "355030802" + national.cnpj + num.padStart(13, "0") + "0".repeat(14);
  const ok = (num: string, env = 1) => ({
    state: "issued" as const,
    remote: key(num),
    number: num,
    reason: null,
    xml:
      '<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS' +
      key(num) +
      '"><cStat>100</cStat><nNFSe>' +
      num +
      "</nNFSe><DPS><infDPS><tpAmb>" +
      env +
      "</tpAmb></infDPS></DPS></infNFSe></NFSe>",
  });
  issue.mockResolvedValueOnce(ok("1", 2));
  const attempts = await Promise.allSettled(
    [1, 2].map(() => operate("a", demo.id, "issue", undefined, actor)),
  );
  expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
  expect(issue).toHaveBeenCalledTimes(1);
  expect(issue.mock.calls[0]?.[1].number).toBe("1");
  const rollback = new FormData();
  rollback.set("nextNumber", "1");
  await expect(saveNational("a", cfg, rollback, actor)).rejects.toThrow(
    /numeração/,
  );
  const sandbox = await settings("a");
  expect(sandbox?.certificate?.tested).toBe(true);
  expect(JSON.stringify(sandbox)).not.toMatch(
    /synthetic|fingerprint|credential/,
  );
  await expect(
    saveNational("a", { ...live, code: "010401" }, form, actor),
  ).rejects.toThrow(/homologação/);
  const query = (id: string) => new URLSearchParams({ id, format: "xml" });
  expect((await fiscalDocument("a", query(demo.id), "c")).status).toBe(404);
  expect((await fiscalDocument("a", query(demo.id), null)).status).toBe(200);
  await saveNational("a", live, form, actor);
  const f = (await draft(
    "a",
    { ...request, environment: "production" },
    live,
    actor,
  ))!;
  issue.mockRejectedValueOnce(new Error("simulated disconnect"));
  await expect(operate("a", f.id, "issue", undefined, actor)).rejects.toThrow(
    /confirmação/,
  );
  await expect(operate("a", f.id, "issue", undefined, actor)).rejects.toThrow();
  await expect(reviseDraft("a", f.id, actor, "refresh")).rejects.toThrow();
  expect(issue).toHaveBeenCalledTimes(2);
  await db`update fiscal_invoice set operation_started_at=now()-interval '8 days',updated_at=now()-interval '6 minutes' where id=${f.id}`;
  await syncFiscal("a");
  expect(status).not.toHaveBeenCalled();
  status.mockResolvedValueOnce(ok("2"));
  await operate("a", f.id, "status", undefined, actor);
  expect(status.mock.calls[0]?.[1]).toBe(sefin.dpsId(issue.mock.calls[1]![1]));
  expect(status.mock.calls[0]?.[2]).toEqual(issue.mock.calls[1]?.[1]);
  const [stored] =
    await db`select request_cipher,document_cipher from fiscal_invoice where id=${f.id}`;
  expect(stored?.document_cipher).toBeTruthy();
  expect(JSON.stringify(stored)).not.toMatch(/52998224725|<NFSe/);
  expect((await fiscalDocument("a", query(f.id), "other")).status).toBe(404);
  expect((await fiscalDocument("b", query(f.id), "c")).status).toBe(404);
  expect(await (await fiscalDocument("a", query(f.id), "c")).text()).toBe(
    ok("2").xml,
  );
  const change = {
    amount: 5100,
    description: "Suporte técnico",
    reason: "Correção do valor do serviço.",
  };
  const rep = await reviseDraft("a", f.id, actor, "replace", change);
  await expect(
    reviseDraft("a", f.id, actor, "replace", change),
  ).rejects.toThrow(/substituição/);
  await expect(
    operate("a", f.id, "cancel", change.reason, actor),
  ).rejects.toThrow(/substituição/);
  expect(await reviseDraft("a", rep, actor, "discard")).toBe(f.id);
  const rep2 = await reviseDraft("a", f.id, actor, "replace", change);
  issue.mockResolvedValueOnce({
    state: "error",
    remote: null,
    xml: null,
    number: null,
    reason: "Rejeição fiscal",
  });
  await expect(operate("a", rep2, "issue", undefined, actor)).rejects.toThrow(
    /Rejeição/,
  );
  await reviseDraft("a", rep2, actor, "refresh");
  issue.mockResolvedValueOnce(ok("3"));
  await operate("a", rep2, "issue", undefined, actor);
  expect(issue.mock.calls[3]?.[1].substituteKey).toBe(key("2"));
  expect(issue.mock.calls[3]?.[1].number).toBe("3");
  expect(
    (await portalInvoices("a", "c")).find((n) => n.id === f.id)?.status,
  ).toBe("Substituída");
  cancel.mockImplementationOnce(async () => {
    await expect(
      operate("a", rep2, "status", undefined, actor),
    ).rejects.toThrow(/situação/);
    return {
      state: "cancelled" as const,
      remote: key("3"),
      number: null,
      xml: null,
      eventXml: "<evento/>",
      reason: null,
    };
  });
  await operate("a", rep2, "cancel", change.reason, actor);
  expect(cancel).toHaveBeenCalledTimes(1);
  const payment = {
    ...request,
    environment: live.environment,
    contractId: "ct",
    provider: live.provider,
    amount: 9000,
  };
  await db`insert into commerce_bill(organization_id,environment,order_id,payment_id,amount,due,status,first_paid_at)
    values('a','production','o','pay_old',9000,current_date,'RECEIVED',null),
    ('a','production','o','pay_prior',9000,current_date,'RECEIVED',now()-interval '1 day'),
    ('a','production','o','pay_new',9000,current_date,'RECEIVED',now())`;
  for (const paymentId of ["pay_old", "pay_prior", "pay_new", "pay_new"]) {
    issue.mockResolvedValue(ok("4"));
    await paidInvoice("a", { ...payment, asaasId: paymentId, paymentId });
  }
  expect(issue).toHaveBeenCalledTimes(5);
  expect(
    (await db`select state from fiscal_invoice where payment_ref='pay_old'`)[0]
      ?.state,
  ).toBe("review");
  expect(
    (
      await db`select state from fiscal_invoice where payment_ref='pay_prior'`
    )[0]?.state,
  ).toBe("review");
  // Even with automatic contract issuance active, Inter requires human review.
  const chargeId = randomUUID();
  const paymentId = "inter:" + chargeId;
  const doc = documentHash("a", "52998224725");
  await db`insert into inter_charge
    (id,organization_id,contact_id,environment,reference,provider_id,request_id,signature,payer_name,document_hash,payer,
     description,amount_cents,due_date,state,paid_at,created_by)
    values (${chargeId},'a','c','production','INT15','remote',gen_random_uuid(),'signed','Teste',${doc},'{}',
    'Consultoria',10500,current_date,'open',null,'admin-id')`;
  const eligible = (org = "a", env: "sandbox" | "production" = "production") =>
    receivedCharges(org, env, paymentId);
  await db`insert into settings_module values ('a','inter'),('b','inter')`;
  expect(await eligible()).toEqual([]);
  await db`update inter_charge set state='paid',paid_at=now() where id=${chargeId}`;
  expect(await eligible("b")).toEqual([]);
  expect(await eligible("a", "sandbox")).toEqual([]);
  const [paid] = await eligible();
  expect(paid).toMatchObject({
    paymentId, contactId: "c", amount: 10500, provider: "nacional", asaasId: null, interReference: "INT15",
  });
  const requestInter = { ...paid!, environment: live.environment };
  await paidInvoice("a", requestInter);
  expect(issue).toHaveBeenCalledTimes(5);
  const prepare = () => draft("a", requestInter, live, actor);
  await expect(draft("a", { ...requestInter, amount: 10400 }, live, actor)).rejects.toThrow(/baixa/);
  await expect(draft("a", { ...requestInter, environment: "sandbox" }, cfg, actor)).rejects.toThrow(/ambiente/);
  await db`update inter_charge set document_hash='outro' where id=${chargeId}`;
  await expect(prepare()).rejects.toThrow(/CPF ou CNPJ/);
  await db`update inter_charge set document_hash=${doc} where id=${chargeId}`;
  const concurrent = (await Promise.all([prepare(), prepare()])).filter(Boolean);
  expect(concurrent).toHaveLength(1);
  const invoiceId = concurrent[0]!.id;
  expect(await eligible()).toEqual([]);
  const send = () => operate("a", invoiceId, "issue", undefined, actor);
  await expect(operate("a", invoiceId, "issue")).rejects.toThrow();
  await db`delete from settings_module where organization_id='a' and module='inter'`;
  await expect(send()).rejects.toThrow(/Banco Inter/);
  await db`insert into settings_module values ('a','inter')`;
  await db`update inter_charge set document_hash='outro' where id=${chargeId}`;
  await expect(send()).rejects.toThrow(/CPF ou CNPJ/);
  await db`update inter_charge set document_hash=${doc},state='review',paid_at=null where id=${chargeId}`;
  await expect(send()).rejects.toThrow(/baixa/);
  expect(issue).toHaveBeenCalledTimes(5);
  await db`update inter_charge set state='paid',paid_at=now() where id=${chargeId}`;
  issue.mockResolvedValueOnce(ok("5"));
  await send();
  await expect(send()).rejects.toThrow();
  expect(issue).toHaveBeenCalledTimes(6);
  expect((await db`select payment_ref,state,asaas_id from fiscal_invoice where id=${invoiceId}`)[0])
    .toMatchObject({ payment_ref: paymentId, state: "issued", asaas_id: null });
  await expect(reviseDraft("a", invoiceId, actor, "replace", {
    ...change, amount: requestInter.amount + 1,
  })).rejects.toThrow(/valor.*Banco Inter/);
  await removeCertificate("a", actor);
  expect(await settings("a")).toMatchObject({
    environment: "sandbox",
    automatic: false,
    certificate: null,
  });
  expect(await (await fiscalDocument("a", query(rep2), "c")).text()).toBe(
    ok("3").xml,
  );
  expect(
    (
      await db`select count(*)::int n from fiscal_audit where organization_id='a'`
    )[0]?.n,
  ).toBeGreaterThan(10);
}
