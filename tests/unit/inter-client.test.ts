import { request } from "node:https";
import { EventEmitter } from "node:events";
import forge from "node-forge";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createInterCharge, ensureInterWebhook, findInterCharge, getInterCharge,
  getInterPdf, getInterWebhook, inspectInterCredentials, testInter,
  validateInterInput, InterError, type InterAccess, type InterChargeInput,
} from "@/server/inter/client";

vi.mock("node:https", () => ({ request: vi.fn() }));

// Certificado efêmero e respostas simuladas, sem contas, segredos ou chamadas externas.
const { publicKey, privateKey } = forge.pki.rsa.generateKeyPair(2048);
const cert = forge.pki.createCertificate();
cert.publicKey = publicKey;
cert.serialNumber = "01";
cert.validity.notBefore = new Date("2025-01-01");
cert.validity.notAfter = new Date("2030-01-01");
cert.setSubject([{ name: "commonName", value: "Teste local" }]);
cert.setIssuer(cert.subject.attributes);
cert.sign(privateKey, forge.md.sha256.create());

const challenge = "11111111-2222-4333-b444-555555555555";
const hook = "https://crm.example.org/api/webhooks/inter/teste";
const bearer = {
  access_token: "token-exclusivo", expires_in: 3600, scope: "boleto-cobranca.write boleto-cobranca.read",
};
const input: InterChargeInput = {
  reference: "I123456789ABCDE", amountCents: 12945, dueDate: "2026-08-23",
  description: "Desenvolvimento e hospedagem",
  payer: {
    name: "Cliente Teste", cpfCnpj: "52998224725", street: "Rua das Flores",
    number: "32", district: "Centro", city: "Rio de Janeiro", state: "RJ", zipCode: "20000000",
  },
};
const paid = {
  cobranca: {
    codigoSolicitacao: challenge, seuNumero: input.reference, dataVencimento: input.dueDate,
    situacao: "RECEBIDO", dataSituacao: "2026-08-22", origemRecebimento: "PIX",
    valorNominal: 129.45, valorTotalRecebido: "129.45",
    pagador: { cpfCnpj: input.payer.cpfCnpj },
  },
  boleto: { linhaDigitavel: "0".repeat(47) },
  pix: { pixCopiaECola: "000201BR.GOV.BCB.PIX123456" },
};
type Call = {
  hostname: string; path: string; method: string; cert: string; key: string;
  headers: Record<string, string>; body?: string;
};
let calls: Call[];
let access: InterAccess;
let count = 0;
let replies: [number, unknown][];

beforeEach(() => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-08-22T20:00:00Z"));
  access = {
    organizationId: "empresa-" + ++count, environment: "sandbox", account: "1234",
    clientId: "cliente-local", clientSecret: "segredo+%&",
    certificate: forge.pki.certificateToPem(cert), privateKey: forge.pki.privateKeyToPem(privateKey),
  };
  calls = [];
  replies = [[200, bearer]];
  vi.mocked(request).mockImplementation(((options: Call, receive: (res: EventEmitter) => void) => {
    const req = Object.assign(new EventEmitter(), {
      end(body: string | undefined) {
        calls.push({ ...options, body });
        const next = replies.shift();
        if (!next) return req.emit("error", new Error("Teste sem resposta " + access.clientSecret));
        const [statusCode, data] = next;
        const res = Object.assign(new EventEmitter(), { statusCode, complete: true, destroy: vi.fn() });
        receive(res);
        if (data !== null)
          res.emit("data", Buffer.from(typeof data === "string" ? data : JSON.stringify(data)));
        res.emit("end");
      },
    });
    return req;
  }) as unknown as typeof request);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("API de Cobrança v3 do Inter", () => {
  it("usa mTLS e escopos de cobrança e emite um único boleto com Pix", async () => {
    replies.push([200, { codigoSolicitacao: challenge }], [200, paid]);
    expect(await createInterCharge(access, input)).toEqual(challenge);
    expect(await getInterCharge(access, challenge)).toMatchObject({
      id: challenge, reference: input.reference, paymentMethod: "PIX", amountCents: 12945,
      receivedCents: 12945, pix: paid.pix.pixCopiaECola,
      digitableLine: paid.boleto.linhaDigitavel, cpfCnpj: input.payer.cpfCnpj,
    });
    expect(calls).toHaveLength(3);
    for (const call of calls) {
      expect(call).toMatchObject({
        hostname: "cdpj-sandbox.partners.uatinter.co", cert: access.certificate,
        key: access.privateKey, rejectUnauthorized: true, agent: false, minVersion: "TLSv1.2",
        signal: expect.any(AbortSignal),
      });
      expect(call.body ?? "").not.toContain("PRIVATE KEY");
    }
    expect(calls[0]?.path).toBe("/oauth/v2/token");
    expect(Object.fromEntries(new URLSearchParams(calls[0]?.body))).toEqual({
      client_id: access.clientId, client_secret: access.clientSecret, grant_type: "client_credentials",
      scope: "boleto-cobranca.read boleto-cobranca.write",
    });
    expect(calls[1]).toMatchObject({
      method: "POST", path: "/cobranca/v3/cobrancas",
      headers: { Authorization: "Bearer token-exclusivo", "x-conta-corrente": "1234" },
    });
    expect(JSON.parse(calls[1]!.body!)).toMatchObject({
      seuNumero: input.reference, valorNominal: 129.45, formasRecebimento: ["BOLETO", "PIX"],
      numDiasAgenda: 0, dataVencimento: input.dueDate,
      pagador: { nome: input.payer.name, tipoPessoa: "FISICA", cpfCnpj: input.payer.cpfCnpj },
    });
    expect(calls[2]?.path).toBe("/cobranca/v3/cobrancas/" + challenge);
  });

  it("isola empresa, ambiente, conta e renovação das credenciais, inclusive em paralelo", async () => {
    replies.push([404, null], [404, null]);
    await Promise.all([testInter(access), testInter(access)]);
    expect(calls.filter((c) => c.path.includes("oauth"))).toHaveLength(1);
    for (const change of [
      { organizationId: "outra" }, { clientSecret: "rotacionado" },
      { account: "6789" }, { environment: "production" as const },
    ]) {
      replies.push([200, bearer], [404, null]);
      await testInter({ ...access, ...change });
    }
    expect(calls.at(-1)?.hostname).toBe("cdpj.partners.bancointer.com.br");
    vi.setSystemTime(Date.now() + 3600000);
    replies.push([200, bearer], [404, null]);
    await testInter(access);
    expect(calls.filter((c) => c.path.includes("oauth"))).toHaveLength(6);
  });

  it("recusa chave incompatível, certificado vencido e ambiente local sem tráfego", async () => {
    const other = forge.pki.rsa.generateKeyPair(2048);
    expect(inspectInterCredentials(access)).toBe("2030-01-01T00:00:00.000Z");
    expect(() => inspectInterCredentials({ ...access, privateKey: forge.pki.privateKeyToPem(other.privateKey) }))
      .toThrow(InterError);
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
    await expect(testInter(access)).rejects.toThrow(/simulador/);
    vi.setSystemTime(new Date("2030-02-04"));
    expect(() => inspectInterCredentials(access)).toThrow(/vencido/);
    expect(calls).toHaveLength(0);
  });

  it("confere valor, identificação e horário-limite para o vencimento em Brasília", () => {
    for (const change of [
      { amountCents: 249 }, { amountCents: 250.1 }, { reference: "a".repeat(16) },
      { payer: { ...input.payer, cpfCnpj: "11111111111" } }, { dueDate: "2026-02-29" },
    ]) expect(() => validateInterInput({ ...input, ...change })).toThrow(InterError);
    const today = { ...input, dueDate: "2026-08-22", amountCents: 250 };
    vi.setSystemTime(new Date("2026-08-22T22:59:59Z"));
    expect(() => validateInterInput(today)).not.toThrow();
    vi.setSystemTime(new Date("2026-08-22T23:00:00Z"));
    expect(() => validateInterInput(today)).toThrow(/19h59/);
  });

  it("aceita dados parciais no processamento e não deduz Pix no boleto sem chave", async () => {
    replies.push(
      [200, { cobranca: { codigoSolicitacao: challenge, situacao: "EM_PROCESSAMENTO" } }],
      [200, { cobranca: { ...paid.cobranca, origemRecebimento: "BOLETO" }, boleto: paid.boleto }],
    );
    await expect(getInterCharge(access, challenge)).resolves.toMatchObject({
      status: "EM_PROCESSAMENTO", amountCents: null, cpfCnpj: null, pix: null, digitableLine: null,
    });
    await expect(getInterCharge(access, challenge)).resolves.toMatchObject({ paymentMethod: "BOLETO", pix: null });
  });

  it("não repete POST em erros de transporte nem propaga resposta bruta ou segredos", async () => {
    for (const reply of [[503, access.clientSecret], [302, ""], [200, paid], [200, "x".repeat(1048577)], null] as const) {
      if (reply) replies.push([reply[0], reply[1]]);
      const error = await createInterCharge(access, input).catch((err: InterError) => err);
      expect(error).toBeInstanceOf(InterError);
      expect(String(error)).not.toContain(access.clientSecret);
      expect(error).toMatchObject({ rejected: false });
    }
    expect(calls.filter((c) => c.path.endsWith("cobrancas"))).toHaveLength(5);
  });

  it("recupera a cobrança pela referência apenas quando o detalhe coincide integralmente", async () => {
    const one = { cobrancas: [paid], totalPaginas: 1, ultimaPagina: true, totalElementos: 1 };
    replies.push(
      [200, { cobrancas: [] }], [200, one], [200, paid],
      [200, { ...one, totalElementos: 2 }], [200, one], [200, paid],
    );
    await expect(findInterCharge(access, input)).resolves.toBeNull();
    await expect(findInterCharge(access, input)).resolves.toMatchObject({ id: challenge });
    const url = new URL(calls[1]!.path, "https://example.org");
    expect(url.searchParams.get("seuNumero")).toBe(input.reference);
    expect(url.searchParams.get("dataInicial")).toBe(input.dueDate);
    expect(url.searchParams.get("dataFinal")).toBe(input.dueDate);
    expect(url.href).not.toContain(input.payer.cpfCnpj);
    await expect(findInterCharge(access, input)).rejects.toThrow(/mais de uma/);
    await expect(findInterCharge(access, { ...input, amountCents: 400 })).rejects.toThrow(/não corresponde/);
    expect(calls.slice(1).every((c) => c.method === "GET")).toBe(true);
  });

  it("recusa identificador divergente, dados financeiros inválidos ou caminhos injetados", async () => {
    replies.push([200, paid], [200, { ...paid, cobranca: { ...paid.cobranca, valorNominal: "129.455" } }]);
    await expect(getInterCharge(access, "../webhook")).rejects.toThrow(/inválido/);
    await expect(getInterCharge(access, challenge.replace("11", "12"))).rejects.toThrow(InterError);
    await expect(getInterCharge(access, challenge)).rejects.toThrow(InterError);
    expect(calls).toHaveLength(3);
  });

  it("valida o PDF retornado pelo banco", async () => {
    const pdf = Buffer.from("%PDF-1.4\n%%EOF");
    replies.push([200, { pdf: pdf.toString("base64") }], [200, { pdf: Buffer.from("<html>").toString("base64") }]);
    await expect(getInterPdf(access, challenge)).resolves.toEqual(pdf);
    await expect(getInterPdf(access, challenge)).rejects.toThrow(InterError);
    expect(calls[1]?.path).toBe("/cobranca/v3/cobrancas/" + challenge + "/pdf");
  });

  it("só cadastra webhook HTTPS quando o Inter confirma a ausência, preservando URLs existentes", async () => {
    replies.push([200, { webhookUrl: "https://outra.example.org/inter" }], [500, null], [404, null],
      [204, null], [200, { webhookUrl: hook }], [200, { webhookUrl: hook }]);
    await expect(ensureInterWebhook(access, "http://example.org")).rejects.toThrow(/HTTPS/);
    await expect(ensureInterWebhook(access, hook)).rejects.toThrow(/preservou/);
    await expect(ensureInterWebhook(access, hook)).rejects.toThrow(InterError);
    await ensureInterWebhook(access, hook);
    await ensureInterWebhook(access, hook);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
    expect(JSON.parse(calls.find((c) => c.method === "PUT")!.body!)).toEqual({ webhookUrl: hook });
  });

  it("renova a autorização após 401 sem expor a credencial ou reenviar automaticamente", async () => {
    replies.push([401, access.clientSecret], [200, bearer], [404, null]);
    await expect(getInterWebhook(access)).rejects.toMatchObject({ httpStatus: 401 });
    await expect(getInterWebhook(access)).resolves.toBeNull();
    expect(calls.filter((c) => c.path.includes("oauth"))).toHaveLength(2);
  });

  it("não tenta gravar webhook se a autenticação cair ou faltar permissão", async () => {
    replies = [[404, null], [200, { ...bearer, scope: "boleto-cobranca.read" }]];
    await expect(ensureInterWebhook(access, hook)).rejects.toThrow(/autenticar/);
    await expect(ensureInterWebhook(access, hook)).rejects.toThrow(/emissão/);
    expect(calls.every((c) => c.path === "/oauth/v2/token")).toBe(true);
  });

  it("impede dois cadastros concorrentes na mesma conta", async () => {
    replies.push([404, null], [204, null], [200, { webhookUrl: hook }]);
    const first = ensureInterWebhook(access, hook);
    await expect(ensureInterWebhook(access, hook + "-outra")).rejects.toThrow(/andamento/);
    await first;
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("limita consultas ao webhook a cinco por minuto por integração", async () => {
    for (let i = 0; i < 5; i++) {
      replies.push([404, null]);
      await expect(getInterWebhook(access)).resolves.toBeNull();
    }
    await expect(getInterWebhook(access)).rejects.toMatchObject({ status: 429 });
    vi.setSystemTime(Date.now() + 61000);
    replies.push([404, null]);
    await expect(getInterWebhook(access)).resolves.toBeNull();
    expect(calls).toHaveLength(7);
  });
});
