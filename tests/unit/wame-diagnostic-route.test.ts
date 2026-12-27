import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";

const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()),
  requireSession: session,
}));

import { POST } from "@/app/api/settings/whatsapp/test/wame/route";

const key = "demo-12345";
const provider = vi.fn<typeof fetch>();
const send = (body: unknown = { key }, type = "application/json") =>
  POST(new Request("http://localhost/api/settings/whatsapp/test/wame", {
    method: "POST",
    headers: { "content-type": type },
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  vi.stubEnv("WAME_DIAGNOSTIC_ENABLED", "true");
  vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "false");
  vi.stubGlobal("fetch", provider.mockReset());
  session.mockResolvedValue({ organizationId: crypto.randomUUID(), userId: "tester", role: "owner" });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Diagnóstico da WAME no WhatsApp", () => {
  it("fica desligado por padrão", async () => {
    vi.stubEnv("WAME_DIAGNOSTIC_ENABLED", undefined);
    expect((await send()).status).toBe(404);
    expect(provider).not.toHaveBeenCalled();
  });

  it("restringe a consulta a administradores", async () => {
    session.mockResolvedValue({ organizationId: "org", userId: "operador", role: "member" });
    expect((await send()).status).toBe(403);
    expect(provider).not.toHaveBeenCalled();
  });

  it("exige JSON e uma chave simples, sem refletir credenciais", async () => {
    expect((await send({ key }, "text/plain")).status).toBe(415);
    const res = await send({ key: "../" + key, url: "https://example.org" });
    expect(res.status).toBe(422);
    expect(await res.text()).not.toContain(key);
    expect(provider).not.toHaveBeenCalled();
  });

  it("devolve somente os estados e não permite cache", async () => {
    provider.mockResolvedValueOnce(Response.json({
      status: 200, instance: { key, phoneConnected: true, blocked: false },
    }));
    const res = await send();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(await res.json()).toEqual({ ok: true, connected: true, blocked: false, webhook: "unknown" });
  });

  it("isola o limite por organização e evita repassar erros do provedor", async () => {
    provider.mockImplementation(async () => new Response(key, { status: 403 }));
    for (let i = 0; i < 6; i++) {
      const res = await send();
      expect(res.status).toBe(422);
      expect(await res.text()).not.toContain(key);
    }
    expect((await send()).status).toBe(429);
    expect(provider).toHaveBeenCalledTimes(6);
    session.mockResolvedValue({ organizationId: "other", userId: "tester", role: "owner" });
    expect((await send()).status).toBe(422);
  });
});
