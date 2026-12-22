import { afterEach, expect, test, vi } from "vitest";
import {
  issueBody,
  request,
  result,
  safeDocument,
  type Config,
} from "@/server/fiscal/provider";

const config: Config = {
  environment: "sandbox",
  provider: "asaas",
  automatic: false,
  code: "010700",
  service: "Consultoria",
  taxes: { retainIss: false, iss: 2 },
  useId: false,
};
const src = { id: "abc", asaas_id: "pay_456", amount: 11234, title: "Serviço" };
const notaas: Config = { ...config, provider: "notaas" };
afterEach(() => vi.unstubAllGlobals());

test("Asaas usa cobrança ou cliente, valor em reais e não altera a cobrança", () => {
  const body = issueBody(config, src, null);
  expect(body).toMatchObject({
    value: 112.34,
    payment: "pay_456",
    municipalServiceCode: "010700",
    updatePayment: false,
  });
  expect(body).not.toHaveProperty("customer");
  expect(
    issueBody(
      { ...config, useId: true },
      { ...src, asaas_id: "cus_123" },
      null,
    ),
  ).toMatchObject({ customer: "cus_123", municipalServiceId: "010700" });
  expect(() => issueBody(config, { ...src, asaas_id: null }, null)).toThrow(
    /pagador/,
  );
  expect(() => issueBody({ ...config, taxes: {} }, src, null)).toThrow(
    /retainIss/,
  );
});
test("Asaas consulta autorização sem repetir a emissão", async () => {
  const fn = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ status: "SCHEDULED", id: "inv_123" }),
    )
    .mockResolvedValueOnce(
      Response.json({
        id: "inv_123",
        number: "123",
        status: "AUTHORIZED",
        pdfUrl: "https://asaas.com/test.pdf",
      }),
    );
  vi.stubGlobal("fetch", fn);
  expect(
    (
      await request(
        config,
        "key",
        "issue",
        src.id,
        undefined,
        issueBody(config, src, null),
      )
    ).state,
  ).toBe("pending");
  expect(
    await request(config, "key", "status", src.id, "inv_123"),
  ).toMatchObject({
    number: "123",
    state: "issued",
    pdf: "https://asaas.com/test.pdf",
  });
  expect(fn.mock.calls[1]![0]).toBe(
    "https://api-sandbox.asaas.com/v3/invoices/inv_123",
  );
  expect(fn.mock.calls[1]![1].method).toBe("GET");
  expect(() =>
    result({ id: "inv_234" }, "status", config, "inv_123"),
  ).toThrow();
});
test("Notaas em homologação só valida, sem emissão ou cancelamento", async () => {
  const fn = vi.fn().mockResolvedValueOnce(Response.json({ valid: true }));
  vi.stubGlobal("fetch", fn);
  expect(() => issueBody(notaas, src, null)).toThrow(/faturamento/);
  const payload = issueBody(notaas, src, {
    cpfCnpj: "12345678901",
    email: "teste@example.com",
    name: "Teste",
    postalCode: "00000000",
    address: "Rua",
    addressNumber: "1",
    province: "Centro",
    city: "Vitória",
    state: "ES",
    complement: "",
    phone: "0000000000",
  });
  expect(payload).toMatchObject({
    dryRun: true,
    referencia: "abc",
    valores: { total: 112.34 },
    tomador: { cpf: "12345678901" },
  });
  await expect(
    request(notaas, "key", "issue", "abc", undefined, { dryRun: false }),
  ).rejects.toThrow(/validação/);
  await expect(
    request(notaas, "key", "cancel", "abc", "inv_1"),
  ).rejects.toThrow(/validação/);
  expect(
    await request(notaas, "key", "issue", "abc", undefined, payload),
  ).toMatchObject({ state: "validated", remote: null });
  expect(fn).toHaveBeenCalledTimes(1);
  expect(fn.mock.calls[0]![1].headers["Idempotency-Key"]).toBe("abc");
});
test("Notaas distingue ambientes, pedido de cancelamento e rejeição", () => {
  const c = { ...notaas, environment: "production" as const };
  expect(() =>
    result(
      { status: "issued", invoiceId: "inv", ambiente: "homologacao" },
      "status",
      c,
    ),
  ).toThrow();
  expect(
    result(
      { invoiceId: "inv", status: "issued", cancelOutcome: "pending_analysis" },
      "status",
      c,
    ),
  ).toMatchObject({ state: "cancelling" });
  expect(
    result(
      { invoiceId: "inv", status: "issued", cancelOutcome: "rejected" },
      "status",
      c,
    ),
  ).toMatchObject({
    state: "issued",
    reason: expect.stringMatching(/recusado/),
  });
  expect(
    result({ invoiceId: "inv", status: "cancelled" }, "status", c).state,
  ).toBe("cancelled");
});
test("Não reenvia erros ambíguos nem revela informações do provedor", async () => {
  const fn = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ key: "secret" }, { status: 500 }));
  vi.stubGlobal("fetch", fn);
  await expect(request(config, "key", "issue", src.id)).rejects.toThrow(
    /^Resposta inconclusiva$/,
  );
  expect(fn).toHaveBeenCalledTimes(1);
  for (const url of [
    "javascript:alert(1)",
    "http://example.com",
    "https://token@example.com",
    "data:text/html,abc",
  ])
    expect(safeDocument(url)).toBeNull();
});
