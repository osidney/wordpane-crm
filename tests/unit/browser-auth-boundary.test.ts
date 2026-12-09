import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withAuth } from "@/lib/api";
import { browserSessionWriteAllowed, hostOnlyAuthCookies } from "@/lib/auth/browser-boundary";
import { middleware } from "@/middleware";
import { endPortalSession, portalSession } from "@/server/customer-portal/access";

const origin = "https://cliente.wordpanecrm.com.br";
const sibling = "https://sandbox.demo.wordpanecrm.com.br";
const jar = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));

vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => ({ userId: "u1", organizationId: "org1", role: "owner" }),
}));
vi.mock("@/server/access/authorize", () => ({ authorizeCrmRequest: async () => null }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL: origin }),
}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("cookies de sessão isolados por host", () => {
  it("emite o cookie real do Better Auth como __Host- e ignora o nome legado", async () => {
    const auth = betterAuth({
      baseURL: origin,
      secret: "fixed-long-secret-used-only-in-tests-123456",
      database: memoryAdapter({ user: [], account: [], session: [], verification: [] }),
      emailAndPassword: { enabled: true },
      advanced: hostOnlyAuthCookies(origin),
    });
    const signup = await auth.handler(new Request(origin + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ name: "Pessoa Teste", email: "pessoa@example.test", password: "password-1234" }),
    }));
    expect(signup.status).toBe(200);
    const cookie = signup.headers.getSetCookie().find((value) => value.startsWith("__Host-wordpane.session_token="));
    expect(cookie).toBeDefined();
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).not.toMatch(/;\s*Domain=/i);
    const pair = cookie!.split(";")[0]!;
    const sessionWithCookie = (value: string) => auth.handler(new Request(origin + "/api/auth/get-session", {
      headers: { cookie: value },
    })).then((response) => response.json());
    expect(await sessionWithCookie(pair)).toMatchObject({ user: { email: "pessoa@example.test" } });
    expect(await sessionWithCookie(pair.replace("__Host-wordpane.", "__Secure-better-auth."))).toBeNull();
  }, 30_000);

  it("recusa configuração explícita do prefixo em HTTP", () => {
    expect(() => hostOnlyAuthCookies("http://localhost:3000")).toThrow("HTTPS");
  });

  it("usa e remove o cookie __Host- do portal quando habilitado", async () => {
    vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "true");
    expect(await portalSession("org1")).toBeNull();
    expect(jar.get).toHaveBeenCalledWith("__Host-wordpane_customer_portal");
    await endPortalSession(null);
    expect(jar.set).toHaveBeenCalledWith("__Host-wordpane_customer_portal", "", {
      path: "/", secure: true, httpOnly: true, maxAge: 0,
    });
    vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "");
    await endPortalSession(null);
    expect(jar.set).toHaveBeenCalledWith("wordpane_customer_portal", "", { path: "/portal", maxAge: 0 });
  });
});

describe("origem das alterações autenticadas por cookie", () => {
  it("mantém leituras e callbacks GET, limita escritas à origem exata", () => {
    const allowed = (method: string, headers?: HeadersInit) =>
      browserSessionWriteAllowed(new Request(origin, { method, headers }), origin);
    expect(allowed("GET", { "sec-fetch-site": "cross-site" })).toBe(true);
    expect(allowed("POST", { origin, "sec-fetch-site": "same-origin" })).toBe(true);
    expect(allowed("PATCH", { referer: origin + "/contatos" })).toBe(true);
    expect(allowed("POST", { origin: sibling, "sec-fetch-site": "same-site" })).toBe(false);
    expect(allowed("PATCH", { origin, "sec-fetch-site": "same-site" })).toBe(false);
    expect(allowed("PUT", { origin: "null", referer: origin })).toBe(false);
    expect(allowed("DELETE")).toBe(false);
  });

  it("aplica a verificação no wrapper de sessão apenas com a opção habilitada", async () => {
    const handler = vi.fn(async (_session, _request: Request) => new Response(null, { status: 204 }));
    const route = withAuth(handler);
    const request = () => new Request(origin, { method: "POST", headers: { origin: sibling } });
    vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "");
    expect((await route(request())).status).toBe(204);
    vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "true");
    expect((await route(request())).status).toBe(403);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("aplica a verificação às mutações no portal e preserva leituras e caminhos externos", () => {
    vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "true");
    vi.stubEnv("APP_BASE_URL", origin);
    const request = (path: string, method: string, caller: string) =>
      new NextRequest(origin + path, { method, headers: { origin: caller } });
    expect(middleware(request("/portal", "POST", origin)).status).toBe(200);
    expect(middleware(request("/portal/chamados", "POST", sibling)).status).toBe(403);
    expect(middleware(request("/portal", "GET", sibling)).status).toBe(200);
    expect(middleware(request("/api/webhooks/wa", "POST", sibling)).status).toBe(200);
    vi.stubEnv("APP_BASE_URL", undefined);
    expect(middleware(request("/portal", "POST", origin)).status).toBe(403);
    vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "");
    expect(middleware(request("/portal", "POST", sibling)).status).toBe(200);
  });
});
