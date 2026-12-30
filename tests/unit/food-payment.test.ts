import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ZodType } from "zod";
import { ProviderError, type Access, type Payment } from "@/server/asaas/client";
import { issueFoodCard, issueFoodPix, reconcileFoodPayments, saveFoodPix } from "@/server/food/payment";

const stub = vi.hoisted(() => ({
  sql: vi.fn(), begin: vi.fn(), request: vi.fn(), credentials: vi.fn(), enabled: vi.fn(),
  customer: vi.fn(), event: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => Object.assign(stub.sql, { begin: stub.begin }) }));
vi.mock("@/server/asaas/access", () => ({ asaasEnabled: stub.enabled, credentials: stub.credentials }));
vi.mock("@/server/asaas/charges", () => ({ ensureCustomer: stub.customer }));
vi.mock("@/server/asaas/client", async original => ({
  ...await original<typeof import("@/server/asaas/client")>(), requestAsaas: stub.request,
}));
vi.mock("@/server/food/service", () => ({ appendFoodEvent: stub.event }));

const id = crypto.randomUUID();
const org = "empresa";
const slug = "forno";
const reference = "food:" + id;
const access: Access = { environment: "sandbox", key: "somente-teste" };
const trusted = "https://sandbox.asaas.com/i/abc";
const paymentPath = "/payments/pay_1";
const listPath = "/payments?limit=2&externalReference=" + encodeURIComponent(reference);
const payload = "pix-simulado";
const image = "aW1hZ2Vt";
const pending: Payment = {
  id: "pay_1", customer: "cus_1", status: "PENDING", value: 49.9, externalReference: reference,
  billingType: "CREDIT_CARD", dueDate: "2027-01-01", invoiceUrl: trusted,
};

function order() {
  return {
    org, id, method: "card", total: 4990, pix: "sandbox", timezone: "America/Sao_Paulo",
    state: "awaiting", payState: "pending", created: new Date().toISOString(),
    provider: null as string | null, payer: JSON.stringify({ cipher: "simulado" }) as string | null,
    attempted: false, url: null as string | null,
  };
}
let row = order();
let current: Payment;
let found: Payment[];
let postError: ProviderError | undefined;
let getError: ProviderError | undefined;
const posts = () => stub.request.mock.calls.filter(call => call[1] === "/payments");
const webhook = (external = reference, provider = pending.id) => saveFoodPix(org, "sandbox", provider, external, access);

beforeEach(() => {
  vi.resetAllMocks();
  row = order();
  current = { ...pending };
  found = [];
  postError = undefined;
  getError = undefined;
  stub.enabled.mockReturnValue(true);
  stub.credentials.mockResolvedValue(access);
  stub.customer.mockResolvedValue("cus_1");
  stub.begin.mockImplementation(async operation => operation(stub.sql));

  // O SELECT devolve uma foto dos dados. A disputa pelo POST só se resolve
  // quando a atualização condicionada consegue reservar a linha do pedido.
  stub.sql.mockImplementation((parts: TemplateStringsArray, ...args: unknown[]) => {
    const sql = parts.join("?").replace(/\s+/g, " ").trim();
    if (sql.startsWith("o.pay_method as method")) return "pixSelect";
    if (sql.includes("where s.slug=")) {
      expect(sql).toContain("s.published");
      expect(sql).toContain("m.module='food'");
      return args[1] === slug && args[2] === id && args[3] === row.method ? [{ ...row }] : [];
    }
    if (sql.endsWith("for update of o")) {
      const [, organization, orderId, environment, provider] = args;
      return organization === org && orderId === id && environment === row.pix &&
        (row.provider === provider || row.provider === null && row.attempted) ? [{ ...row }] : [];
    }
    if (sql.startsWith("update food_order set was_pix_requested=true")) {
      expect(sql).toContain("not was_pix_requested");
      expect(args).toEqual([id, org]);
      if (row.attempted || row.provider || row.state !== "awaiting") return [];
      row.attempted = true;
      return [{ id }];
    }
    if (sql.startsWith("update food_order set was_pix_requested=false")) {
      if (!row.provider) row.attempted = false;
      return [];
    }
    if (sql.startsWith("update food_order set provider_payment=")) {
      expect(args.slice(-2)).toEqual([org, id]);
      const [provider, state, payState, url] = args;
      Object.assign(row, { provider, state, payState, url, payer: null });
      return [];
    }
    if (sql.startsWith("update food_order set payment_state='failed'")) {
      row.payState = "failed";
      return [];
    }
    if (sql.includes("skip locked")) {
      return row.attempted && row.state === "awaiting" ? [{ org, id, pix: row.pix, provider: row.provider }] : [];
    }
    throw Error("Consulta inesperada no teste de pagamento");
  });

  stub.request.mockImplementation(async (account: Access, path: string, schema: ZodType, body?: unknown) => {
    expect(account).toEqual(access);
    if (path === listPath) return schema.parse({ data: found });
    if (path === "/payments") {
      expect(body).toMatchObject({
        customer: pending.customer, externalReference: reference, value: 49.9,
        billingType: row.method === "pix" ? "PIX" : "CREDIT_CARD",
      });
      if (postError) throw postError;
      return schema.parse(current);
    }
    if (path === paymentPath) {
      if (getError) throw getError;
      return schema.parse(current);
    }
    if (path === paymentPath + "/pixQrCode") return schema.parse({ payload, encodedImage: image });
    throw Error("Caminho inesperado no simulador Asaas");
  });
});

describe("Pedido por cartão ou Pix", () => {
  it.each(["card","pix"])("não oferece pagamento de novo se %s foi confirmado entre leituras",async method=>{
    row.method=method;
    row.provider=pending.id;
    current={...pending,billingType:method==="card"?"CREDIT_CARD":"PIX",status:"CONFIRMED"};
    stub.request.mockResolvedValueOnce({...current,status:"PENDING"});
    if(method==="card") expect(await issueFoodCard(slug,id)).toEqual({url:null});
    else expect(await issueFoodPix(slug,id)).toEqual({payload:null,qr:null});
    expect(row.payState).toBe("paid");
    expect(posts()).toHaveLength(0);
  });
  it("não mostra fatura excluída mesmo se o estado ainda for pendente",async()=>{
    current={...pending,deleted:true};
    await expect(issueFoodCard(slug,id)).rejects.toThrow(/indisponível/);
    expect(row.payState).toBe("failed");
  });
  it("cria a cobrança de cartão com referência do pedido e reutiliza a mesma fatura", async () => {
    expect(await issueFoodCard(slug, id)).toEqual({ url: trusted });
    expect(row).toMatchObject({ provider: pending.id, url: trusted, payer: null, attempted: true });
    expect(stub.credentials).toHaveBeenCalledWith(org, "sandbox");
    expect(stub.request.mock.calls[0]?.[1]).toBe(listPath);
    expect(await issueFoodCard(slug, id)).toEqual({ url: trusted });
    expect(posts()).toHaveLength(1);
    expect(stub.customer).toHaveBeenCalledTimes(1);
    expect(stub.event).not.toHaveBeenCalled();
  });

  it.each([
    null, "http://asaas.com/i/abc", "https://asaas.com.example.test/i/abc", "https://fakeasaas.com/i/abc",
    "https://user@asaas.com/i/abc", "https://asaas.com:9090/i/abc", "https://asaas.com/i/abc|outro",
  ])("nunca devolve nem armazena fatura de URL inválida ou ausente (%s)", async invoiceUrl => {
    current.invoiceUrl = invoiceUrl;
    await expect(issueFoodCard(slug, id)).rejects.toThrow("fatura ainda não está disponível");
    expect(row.url).toBeNull();
    current.invoiceUrl = trusted;
    expect(await issueFoodCard(slug, id)).toEqual({ url: trusted });
    expect(posts()).toHaveLength(1);
  });

  it("gera o QR somente para Pix pendente e não cobra novamente ao confirmar", async () => {
    row.method = "pix";
    current.billingType = "PIX";
    expect(await issueFoodPix(slug, id)).toEqual({ qr: image, payload });
    current.status = "RECEIVED";
    expect(await issueFoodPix(slug, id)).toEqual({ qr: null, payload: null });
    expect(stub.request.mock.calls.filter(call => call[1].endsWith("/pixQrCode"))).toHaveLength(1);
    expect(posts()).toHaveLength(1);
    expect(row).toMatchObject({ state: "new", payState: "paid" });
    expect(stub.event).toHaveBeenCalledWith(stub.sql, org, id, "new", "asaas");
  });

  it("não disponibiliza cartão se já houve confirmação, nem usa o método errado", async () => {
    await expect(issueFoodPix(slug, id)).rejects.toThrow("indisponível");
    current.status = "CONFIRMED";
    expect(await issueFoodCard(slug, id)).toEqual({ url: null });
    await expect(issueFoodCard(slug, id)).rejects.toThrow("não está aguardando");
    expect(posts()).toHaveLength(1);
  });

  it("recusa loja incorreta, integração desligada ou prazo expirado antes de consultar o Asaas", async () => {
    await expect(issueFoodCard("outra", id)).rejects.toThrow("indisponível");
    stub.enabled.mockReturnValueOnce(false);
    await expect(issueFoodCard(slug, id)).rejects.toThrow("indisponível");
    row.created = new Date(Date.now() - 21 * 60_000).toISOString();
    await expect(issueFoodCard(slug, id)).rejects.toThrow("prazo");
    expect(stub.request).not.toHaveBeenCalled();
  });

  it("permite somente um POST em duas solicitações concorrentes", async () => {
    const results = await Promise.allSettled([issueFoodCard(slug, id), issueFoodCard(slug, id)]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(posts()).toHaveLength(1);
  });

  it.each([0, 502])("não repete o POST inconclusivo (%i) mesmo que a consulta volte vazia", async code => {
    postError = new ProviderError(code);
    await expect(issueFoodCard(slug, id)).rejects.toBe(postError);
    expect(row.attempted).toBe(true);
    await expect(issueFoodCard(slug, id)).rejects.toThrow("Aguardando confirmação");
    await reconcileFoodPayments();
    expect(row.provider).toBeNull();
    current.status = "CONFIRMED";
    found = [current];
    await reconcileFoodPayments();
    expect(row).toMatchObject({ provider: current.id, state: "new", payState: "paid" });
    expect(posts()).toHaveLength(1);
  });

  it("retoma o Pix por referência após timeout sem segunda cobrança", async () => {
    row.method = "pix";
    current.billingType = "PIX";
    postError = new ProviderError(0);
    await expect(issueFoodPix(slug, id)).rejects.toBe(postError);
    found = [current];
    expect(await issueFoodPix(slug, id)).toEqual({ qr: image, payload });
    expect(posts()).toHaveLength(1);
  });

  it("libera a reserva quando o provedor rejeita expressamente a cobrança", async () => {
    postError = new ProviderError(422);
    await expect(issueFoodCard(slug, id)).rejects.toBe(postError);
    expect(row.attempted).toBe(false);
    expect(row.provider).toBeNull();
  });

  it("encaminha referências duplicadas para conferência sem escolher ou cobrar", async () => {
    found = [current, { ...current, id: "pay_2" }];
    await expect(issueFoodCard(slug, id)).rejects.toThrow("conferência");
    expect(posts()).toHaveLength(0);
    expect(row.provider).toBeNull();
  });
});

describe("Confirmação e conciliação com saveFoodPix", () => {
  beforeEach(() => {
    row.attempted = true;
    row.provider = pending.id;
    current.status = "CONFIRMED";
  });

  it("rejeita referência inválida, outro provedor, outra empresa ou ambiente", async () => {
    expect(await webhook("pedido:" + id)).toBe(false);
    expect(await webhook(reference, "pay_outro")).toBe(false);
    expect(await saveFoodPix("outra", "sandbox", pending.id, reference, access)).toBe(false);
    expect(await saveFoodPix(org, "production", pending.id, reference, access)).toBe(false);
    expect(stub.request).not.toHaveBeenCalled();
    expect(stub.event).not.toHaveBeenCalled();
  });

  it.each([{ value: 50 }, { billingType: "PIX" }, { externalReference: "food:" + crypto.randomUUID() }, { id: "pay_outro" }])(
    "não aprova com divergência no provedor (%o)", async mismatch => {
      current = { ...current, ...mismatch };
      expect(await webhook()).toBe(false);
      expect(row).toMatchObject({ state: "awaiting", payState: "pending" });
      expect(stub.event).not.toHaveBeenCalled();
    },
  );

  it("relê o status atual sob bloqueio e não gera nova etapa para eventos repetidos", async () => {
    expect(await saveFoodPix(org, "sandbox", pending.id, reference, access, pending)).toBe(true);
    expect(row).toMatchObject({ state: "new", payState: "paid" });
    expect(await webhook()).toBe(true);
    current.status = "PENDING";
    expect(await webhook()).toBe(true);
    expect(row.payState).toBe("paid");
    expect(stub.event).toHaveBeenCalledTimes(1);
    expect(stub.request).toHaveBeenCalledTimes(3);
  });

  it("separa pagamento tardio para conferência e não manda o pedido para produção", async () => {
    row.created = new Date(Date.now() - 21 * 60_000).toISOString();
    expect(await webhook()).toBe(true);
    expect(row).toMatchObject({ state: "cancelled", payState: "review" });
    expect(stub.event).toHaveBeenCalledWith(stub.sql, org, id, "cancelled", "asaas");
  });

  it("cancela o pedido ainda novo em caso de reembolso confirmado", async () => {
    row.state = "new";
    row.payState = "paid";
    current.status = "REFUNDED";
    expect(await webhook()).toBe(true);
    expect(row).toMatchObject({ state: "cancelled", payState: "refunded" });
  });

  it("não interpreta timeout de consulta como falha definitiva", async () => {
    getError = new ProviderError(0);
    await expect(webhook()).rejects.toBe(getError);
    expect(row.payState).toBe("pending");
    getError = new ProviderError(404);
    expect(await webhook()).toBe(true);
    expect(row.payState).toBe("failed");
    expect(posts()).toHaveLength(0);
  });
});
