// INTER_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/inter-payments-postgres.test.ts
// Somente PostgreSQL descartável. O transporte bancário e o certificado são simulados.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import { decryptSecret } from "@/lib/crypto";
import { POST } from "@/app/api/webhooks/inter/[key]/route";
import { createCharge } from "@/server/inter/charges";
import { configure, connection, connectionView, credentials } from "@/server/inter/connections";
import { chargeInput } from "@/server/inter/input";
import { linkToken } from "@/server/inter/identity";
import { publicInvoice, publicPdf } from "@/server/inter/public";
import { getCharge, listCharges } from "@/server/inter/read";
import { enqueueWebhook, syncCharge, syncInter } from "@/server/inter/sync";
import { interRequest, InterError } from "@/server/inter/transport";

let db: ReturnType<typeof postgres>;
let orm: ReturnType<typeof drizzle>;
vi.mock("@/lib/db", async () => ({
  schema: await import("@/lib/db/schema"),
  getSql: () => db,
  getDb: () => orm,
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    ENCRYPTION_KEY: Buffer.alloc(32, 4).toString("base64"),
    APP_BASE_URL: "https://example.test",
  }),
}));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiError: vi.fn(), withAuth: vi.fn() }));
vi.mock("@/server/asaas/profile", () => ({ readProfile: async () => null }));
vi.mock("@/server/contact-profile", () => ({ readContactProfile: async () => null }));
vi.mock("@/server/inter/transport", async (original) => ({
  ...(await original<typeof import("@/server/inter/transport")>()),
  inspectInterCredentials: () => "2030-12-01T00:00:00.000Z",
  interRequest: vi.fn(),
}));

const bank = vi.mocked(interRequest);
const a = { userId: "owner-a", role: "owner", organizationId: "a" };
const b = { ...a, userId: "owner-b", organizationId: "b" };
const reader: SessionContext = {
  ...a,
  userId: "viewer",
  role: "member",
  access: {
    memberId: "viewer",
    confidential: false,
    policy: { scope: "all", triage: true, modules: { finance: "read" }, actions: [] },
  },
};
const config = {
  action: "save",
  environment: "production",
  account: "123456789",
  clientId: "fake",
  clientSecret: "fake-client-secret",
  certificate: "fake-cert",
  privateKey: "fake-key",
} as const;
const input = chargeInput.parse({
  requestId: randomUUID(),
  environment: "production",
  description: "Projeto",
  amountCents: 10025,
  dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  payer: {
    contactId: "c",
    name: "Cliente",
    document: "529.982.247-25",
    email: "teste@example.test",
    zip: "01001000",
    address: "Praça",
    number: "1",
    district: "Centro",
    city: "São Paulo",
    state: "SP",
  },
});
const providerId = randomUUID();
const pixCode = "pix-simulado";
const digits = "1".repeat(47);
function detail(reference: string, changes: object = {}) {
  return {
    cobranca: {
      codigoSolicitacao: providerId,
      seuNumero: reference,
      situacao: "A_RECEBER",
      valorNominal: "100.25",
      dataVencimento: input.dueDate,
      pagador: { cpfCnpj: input.payer.document },
      ...changes,
    },
    boleto: { linhaDigitavel: digits },
    pix: { pixCopiaECola: pixCode },
  };
}
const paid = {
  situacao: "RECEBIDO",
  valorTotalRecebido: 100.25,
  origemRecebimento: "PIX",
  dataSituacao: "2026-12-15",
};
const noHook = () => new InterError("Sem webhook", 404, 404);
async function save(org: string, settings: Parameters<typeof configure>[1] = config) {
  bank.mockRejectedValueOnce(noHook());
  await configure(org, settings);
  const row = await connection(org);
  if (!row) throw new Error("Conexão não foi salva.");
  return row;
}
async function webhook(key: string, body: unknown) {
  return POST(
    new Request("https://example.test/api/webhooks/inter/" + key, {
      method: "POST",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ key }) },
  );
}

describe.runIf(process.env.INTER_TEST_POSTGRES === "1")(
  "Banco Inter no PostgreSQL descartável",
  () => {
    const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();
    let id: string;
    beforeAll(async () => {
      vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
      const password = randomUUID();
      id = docker(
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
      for (let n = 0; n < 50; n++) {
        if (
          docker("exec", id, "sh", "-c", "pg_isready -h 127.0.0.1 -U postgres || true").includes(
            "accepting connections",
          )
        )
          break;
        await wait(250);
      }
      db = postgres({
        host: "127.0.0.1",
        port: Number(docker("port", id, "5432/tcp").split(":")[1]),
        username: "postgres",
        database: "postgres",
        password,
      });
      // Reproduz o compartilhamento de conexão e os parsers do CRM.
      orm = drizzle(db);
      await db.unsafe(`
      create table organization(id text primary key, name text default 'Empresa');
      create table contact(id text primary key, organization_id text, name text, phone text, archived_at timestamp, updated_at timestamp);
      create table conversation(contact_id text, is_test boolean);
      create table settings_module(organization_id text, module text);
      create table fiscal_invoice(id text, organization_id text, environment text, payment_ref text);
      insert into organization values ('a'),('b');
      insert into contact values ('c','a','Cliente','5511999999999'),('d','b','Outro',null),('lab','a','Laboratório',null);
      insert into conversation values ('lab',true);
      insert into settings_module values ('a','inter'),('a','fiscal'),('b','inter');
    `);
      await db.unsafe(readFileSync("drizzle/0265_inter_charges.sql", "utf8"));
    }, 60000);
    afterAll(async () => {
      vi.unstubAllEnvs();
      try {
        await db?.end();
      } finally {
        if (id) docker("rm", "-f", id);
      }
    }, 15000);
    beforeEach(async () => {
      bank.mockReset().mockRejectedValue(new Error("Requisição inesperada ao banco simulado."));
      await db.unsafe("truncate inter_charge,inter_connection,fiscal_invoice");
    });

    it("separa credenciais por empresa e ambiente e não altera dados ao testar a conexão", async () => {
      bank.mockRejectedValueOnce(noHook());
      await configure("a", { ...config, action: "test" });
      expect(await connection("a")).toBeNull();
      const row = await save("a");
      expect(credentials(row)).toMatchObject({
        organizationId: "a",
        clientSecret: config.clientSecret,
      });
      expect(JSON.stringify(row)).not.toContain(config.clientSecret);
      expect(connectionView(row, false)).toMatchObject({ accountEnd: null, webhookUrl: null });
      expect(() => credentials({ ...row, organization_id: "b" })).toThrow();
      expect(() => credentials({ ...row, environment: "sandbox" })).toThrow();
      const url = connectionView(row, true)!.webhookUrl;
      bank
        .mockRejectedValueOnce(noHook())
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ webhookUrl: url });
      await configure("a", { action: "webhook" });
      expect(await connection("a")).toMatchObject({ webhook_status: "active" });
      const sandbox = await save("a", { ...config, environment: "sandbox" });
      expect(sandbox.webhook_key).not.toBe(row.webhook_key);
      await expect(createCharge(a, input)).rejects.toMatchObject({ status: 409 });
      expect(await connection("b")).toBeNull();
      expect(bank.mock.calls.filter((c) => c[2] === "POST")).toHaveLength(0);
    });

    it("preserva o endereço de callback ao reconectar sem persistir sua chave em claro", async () => {
      const row = await save("a");
      const [stored] = await db`select * from inter_connection where organization_id='a'`;
      expect(JSON.stringify(stored)).not.toContain(row.webhook_key);
      await configure("a", { action: "disconnect" });
      expect(await connection("a")).toBeNull();
      const url = connectionView(row, true)!.webhookUrl;
      bank.mockResolvedValueOnce({ webhookUrl: url });
      await configure("a", config);
      expect(await connection("a")).toMatchObject({ webhook_status: "active", webhook_key: row.webhook_key });
    });

    it("isola uma mesma referência do provedor e solicitação local entre empresas", async () => {
      const { webhook_key } = await save("a");
      await save("b");
      bank.mockClear().mockResolvedValue({ codigoSolicitacao: providerId });
      const first = await createCharge(a, input);
      const second = await createCharge(b, { ...input, payer: { ...input.payer, contactId: "d" } });
      expect(second.id).not.toBe(first.id);
      expect(bank).toHaveBeenCalledTimes(2);
      await db`update inter_charge set next_check=now()+interval '1 hour'`;
      await webhook(webhook_key, { codigoSolicitacao: providerId });
      bank.mockResolvedValueOnce(detail(first.reference, paid));
      await Promise.all([syncInter("a"), syncInter("b")]);
      expect(bank).toHaveBeenCalledTimes(3);
      expect((await getCharge(a, first.id)).state).toBe("paid");
      expect((await getCharge(b, second.id)).state).toBe("issuing");
      expect((await listCharges(b, new URLSearchParams())).charges.map((c) => c.id)).toEqual([
        second.id,
      ]);
    });

    it("após recusa definitiva não consulta nem repete a mesma solicitação", async () => {
      await save("a");
      bank.mockClear().mockRejectedValueOnce(new InterError("Recusado", 400, 400, true));
      const failed = await createCharge(a, input);
      expect(failed).toMatchObject({ state: "failed", link: null, paidAt: null });
      expect((await createCharge(a, input)).id).toBe(failed.id);
      await syncCharge("a", failed.id, true);
      expect(bank).toHaveBeenCalledTimes(1);
      await configure("a", { action: "disconnect" });
      expect(await connection("a")).toBeNull();
    });

    it("reserva uma única emissão concorrente, protege o pagador e rejeita troca da conta pendente", async () => {
      await save("a");
      for (const contactId of ["d", "lab"]) {
        await expect(
          createCharge(a, { ...input, payer: { ...input.payer, contactId } }),
        ).rejects.toMatchObject({ status: 404 });
      }
      bank.mockResolvedValueOnce({ codigoSolicitacao: providerId });
      const [first, retry, doubleClick] = await Promise.all([
        createCharge(a, input),
        createCharge(a, input),
        createCharge(a, { ...input, requestId: randomUUID() }),
      ]);
      expect(first).toMatchObject({
        state: "issuing",
        dueDate: input.dueDate,
        phone: "5511999999999",
        link: null,
      });
      expect(first.id).toBe(retry.id);
      expect(first.id).toBe(doubleClick.id);
      await expect(createCharge(a, { ...input, amountCents: 9999 })).rejects.toMatchObject({
        status: 409,
      });
      expect(bank.mock.calls.filter((c) => c[2] === "POST")).toHaveLength(1);
      const rows = await db`select * from inter_charge`;
      expect(rows).toHaveLength(1);
      expect(rows[0]?.provider_id).toBe(providerId);
      expect(JSON.stringify(rows[0])).not.toContain(input.payer.document);
      expect(await listCharges(b, new URLSearchParams())).toMatchObject({ total: 0, charges: [] });
      await expect(getCharge(b, first.id)).rejects.toMatchObject({ status: 404 });
      await expect(configure("a", { action: "disconnect" })).rejects.toMatchObject({ status: 409 });
      bank.mockRejectedValueOnce(noHook());
      await expect(configure("a", { ...config, account: "12340000" })).rejects.toMatchObject({
        status: 409,
      });
    });

    it("bloqueia a fatura e o PDF com consulta desatualizada ou em erro até a próxima confirmação", async () => {
      await save("a");
      bank.mockResolvedValueOnce({ codigoSolicitacao: providerId });
      const issued = await createCharge(a, input);
      const params = { id: issued.id, token: linkToken("a", issued.id) };
      bank.mockResolvedValueOnce(detail(issued.reference));
      await syncInter("a");
      const pdf = Buffer.from("%PDF-1.7\nTeste");
      bank.mockResolvedValueOnce({ pdf: pdf.toString("base64") });
      expect(await publicPdf(params)).toEqual(pdf);
      expect(bank).toHaveBeenLastCalledWith(
        expect.objectContaining({ organizationId: "a" }),
        "/" + providerId + "/pdf",
      );
      const blocked = async () => {
        bank.mockClear();
        expect((await getCharge(a, issued.id)).link).toBeNull();
        const invoice = await publicInvoice(params);
        expect(invoice?.available).not.toBe(true);
        expect(invoice?.codes).toBeFalsy();
        expect(await publicPdf(params)).toBeNull();
        expect(bank).not.toHaveBeenCalled();
      };
      await db`update inter_charge set verified_at=now()-interval '61 minutes'`;
      await blocked();
      await db`update inter_charge set verified_at=null`;
      await blocked();
      await db`update inter_charge set verified_at=now(), due_date=current_date-1`;
      await blocked();
      await db`update inter_charge set due_date=${input.dueDate}`;
      await db`update inter_charge set verified_at=now()-interval '2 minutes', last_check=now()-interval '1 minute'`;
      expect((await publicInvoice(params))?.available).toBe(true);
      bank.mockRejectedValueOnce(new Error("Erro temporário"));
      await syncCharge("a", issued.id, true);
      expect(await getCharge(a, issued.id)).toMatchObject({
        state: "open",
        issue: expect.any(String),
      });
      await blocked();
      bank.mockResolvedValueOnce(detail(issued.reference));
      await db`update inter_charge set last_check=now()-interval '1 minute'`;
      await syncCharge("a", issued.id, true);
      expect(await publicInvoice(params)).toMatchObject({
        available: true,
        codes: { pix: pixCode, line: digits },
      });
    });

    it("usa o webhook como aviso, consulta o banco e baixa uma só vez mesmo com vários workers", async () => {
      const row = await save("a");
      const other = await save("b");
      bank.mockResolvedValueOnce({ codigoSolicitacao: providerId });
      const issued = await createCharge(a, input);
      bank.mockClear().mockResolvedValueOnce(detail(issued.reference));
      await Promise.all([
        syncCharge("b", issued.id, true),
        syncInter("a"),
        syncCharge("a", issued.id, true),
      ]);
      expect(bank).toHaveBeenCalledTimes(1);
      const open = await getCharge(a, issued.id);
      expect(open).toMatchObject({
        state: "open",
        hasPix: true,
        link: expect.any(String),
        paidAt: null,
        invoiceId: null,
      });
      expect(await getCharge(reader, issued.id)).toMatchObject({
        phone: null,
        email: null,
        link: null,
      });
      const [codes] = await db`select payment_codes from inter_charge`;
      expect(JSON.stringify(codes)).not.toContain(pixCode);
      expect(JSON.parse(decryptSecret(codes!.payment_codes))).toEqual({
        line: digits,
        pix: pixCode,
      });
      const link = { id: issued.id, token: linkToken("a", issued.id) };
      expect(open.link).toBe(`https://example.test/fatura/inter/${issued.id}/${link.token}`);
      expect(await publicInvoice({ ...link, token: linkToken("b", issued.id) })).toBeNull();
      const invoice = await publicInvoice(link);
      expect(invoice).toMatchObject({
        available: true,
        paid: false,
        codes: { line: digits, pix: pixCode },
      });
      expect(JSON.stringify(invoice)).not.toContain(input.payer.document);
      await db`update inter_charge set last_check=now()-interval '1 minute'`;
      const forged = {
        codigoSolicitacao: providerId,
        situacao: "RECEBIDO",
        valorTotalRecebido: 999999,
      };
      expect((await webhook(row.webhook_key, {})).status).toBe(400);
      await webhook(other.webhook_key, forged);
      await enqueueWebhook("0".repeat(64), [providerId]);
      await syncInter("a");
      expect(bank).toHaveBeenCalledTimes(1);
      expect((await webhook(row.webhook_key, [forged, forged])).status).toBe(200);
      expect((await getCharge(a, issued.id)).state).toBe("open");
      bank.mockResolvedValueOnce(detail(issued.reference, paid));
      await Promise.all([syncInter("a"), syncInter("a"), webhook(row.webhook_key, forged)]);
      const settled = await getCharge(a, issued.id);
      expect(settled).toMatchObject({
        state: "paid",
        method: "pix",
        link: null,
        paidAt: paid.dataSituacao,
      });
      expect(await db`select paid_on::text as day from inter_charge`).toEqual([
        { day: paid.dataSituacao },
      ]);
      expect(await publicInvoice(link)).toMatchObject({
        available: false,
        paid: true,
        codes: null,
      });
      expect(await publicPdf(link)).toBeNull();
      await webhook(row.webhook_key, forged);
      await syncCharge("a", issued.id, true);
      expect(bank).toHaveBeenCalledTimes(2);
      expect((await getCharge(a, issued.id)).paidAt).toBe(settled.paidAt);
      expect(await db`select attempts,payment_codes,next_check from inter_charge`).toEqual([
        { attempts: 2, payment_codes: null, next_check: null },
      ]);
      expect(await db`select * from fiscal_invoice`).toHaveLength(0);
      const ref = "inter:" + issued.id;
      await db`insert into fiscal_invoice values ('other','b','production',${ref}),('sandbox','a','sandbox',${ref})`;
      expect((await getCharge(a, issued.id)).invoiceId).toBeNull();
      await db`insert into fiscal_invoice values ('correct','a','production',${ref})`;
      expect((await getCharge(a, issued.id)).invoiceId).toBe("correct");
      expect((await getCharge(reader, issued.id)).invoiceId).toBeNull();
    });

    it("após timeout consulta por referência e exige o valor exato antes de baixar um boleto", async () => {
      await save("a");
      bank.mockClear().mockRejectedValueOnce(new Error("timeout"));
      const issued = await createCharge(a, input);
      expect(issued.state).toBe("review");
      expect((await createCharge(a, input)).id).toBe(issued.id);
      await db`update inter_charge set next_check=now()`;
      bank
        .mockResolvedValueOnce({ cobrancas: [{ cobranca: { codigoSolicitacao: providerId } }] })
        .mockResolvedValueOnce(detail(issued.reference, { ...paid, valorTotalRecebido: "99.99" }));
      await syncInter("a");
      expect(bank.mock.calls[1]?.[1]).toContain("seuNumero=" + issued.reference);
      expect(await getCharge(a, issued.id)).toMatchObject({
        state: "review",
        paidAt: null,
        link: null,
      });
      bank.mockResolvedValueOnce(
        detail(issued.reference, { ...paid, origemRecebimento: "BOLETO" }),
      );
      await db`update inter_charge set last_check=now()-interval '1 minute'`;
      await syncCharge("a", issued.id, true);
      expect(await getCharge(a, issued.id)).toMatchObject({ state: "paid", method: "boleto" });
      expect(bank.mock.calls.filter((c) => c[2] === "POST")).toHaveLength(1);
    });
  },
);
