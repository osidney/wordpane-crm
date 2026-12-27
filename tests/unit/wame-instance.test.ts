import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inspectWameInstance } from "@/server/wame/instance";

const key = "fake-wame-test-key-123456789";
const endpoint = `https://server.wame.api.br/${key}/instance`;
const request = vi.fn<typeof fetch>();

const privateValues = [key, "Contato privado", "551100000000", "https://example.org/privado"];
const logged = vi.fn();

beforeEach(() => {
  logged.mockClear();
  for (const method of ["log", "warn", "error", "info", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation(logged);
  }
  vi.stubGlobal("fetch", request.mockReset());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  const traces = inspect(logged.mock.calls, { depth: null });
  for (const value of privateValues) expect(traces).not.toContain(value);
});

describe("Consulta da instância WAME", () => {
  it.each(["", " ", "https://example.org", "../outra", "chave?x=1", "a".repeat(257)])(
    "rejeita chave inválida antes de consultar a rede (caso %#)",
    async (invalid) => {
      expect(await inspectWameInstance(invalid)).toStrictEqual({ ok: false, reason: "credentials" });
      expect(request).not.toHaveBeenCalled();
    },
  );

  it("apenas consulta a instância e devolve os indicadores sem dados privados", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    request.mockResolvedValueOnce(Response.json({
      status: 200,
      instance: {
        phoneConnected: true,
        blocked: false,
        user: { name: "Contato privado", id: "551100000000" },
        webhook: { allowWebhook: true, webhookMessage: "https://example.org/privado" },
        key,
      },
    }));

    expect(await inspectWameInstance(key)).toStrictEqual({
      ok: true, connected: true, blocked: false, webhook: "enabled",
    });
    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0]!;
    expect(String(url)).toBe(endpoint);
    expect(options?.method ?? "GET").toBe("GET");
    expect(options?.redirect).toBe("error");
    expect(options?.cache).toBe("no-store");
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(timeout).toHaveBeenCalledOnce();
    expect(timeout.mock.calls[0]![0]).toBeGreaterThan(0);
    expect(options?.signal).toBe(timeout.mock.results[0]!.value);
  });

  it.each([
    [{ allowWebhook: false }, "disabled"],
    [{}, "unknown"],
    [undefined, "unknown"],
  ] as const)("distingue webhook desativado de ausente (%j)", async (webhook, status) => {
    request.mockResolvedValueOnce(Response.json({
      status: 200, instance: { phoneConnected: false, blocked: true, webhook },
    }));
    expect(await inspectWameInstance(key)).toStrictEqual({
      ok: true, connected: false, blocked: true, webhook: status,
    });
  });

  it.each([
    [401, "credentials"],
    [403, "credentials"],
    [429, "rate_limited"],
    [500, "unavailable"],
    [503, "unavailable"],
  ] as const)("classifica HTTP %i sem devolver o erro bruto", async (status, reason) => {
    request.mockResolvedValueOnce(Response.json({ error: endpoint }, { status }));
    expect(await inspectWameInstance(key)).toStrictEqual({ ok: false, reason });
  });

  it.each([
    null,
    { status: 200 },
    { instance: { phoneConnected: true, blocked: false } },
    { status: 200, instance: { blocked: false } },
    { status: 200, instance: { phoneConnected: true } },
    { status: 200, instance: { phoneConnected: "false", blocked: false } },
    { status: 200, instance: { phoneConnected: true, blocked: 0 } },
  ])("recusa respostas incompletas ou com tipos incorretos (%j)", async (payload) => {
    request.mockResolvedValueOnce(Response.json(payload));
    expect(await inspectWameInstance(key)).toStrictEqual({ ok: false, reason: "invalid_response" });
  });

  it("recusa conteúdo que não seja JSON", async () => {
    request.mockResolvedValueOnce(new Response("<html>Indisponível</html>"));
    expect(await inspectWameInstance(key)).toStrictEqual({ ok: false, reason: "invalid_response" });
  });

  it("não devolve nem registra a chave contida em um erro de rede", async () => {
    request.mockRejectedValueOnce(new TypeError(`Falha ao consultar ${endpoint}`));
    expect(await inspectWameInstance(key)).toStrictEqual({ ok: false, reason: "unavailable" });
  });
});
