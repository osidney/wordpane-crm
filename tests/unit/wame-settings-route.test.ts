import { afterEach, beforeEach, expect, it, vi } from "vitest";

const stubs = vi.hoisted(() => ({
  session: vi.fn(), add: vi.fn(), list: vi.fn(), channels: vi.fn(), remove: vi.fn(),
  config: vi.fn(), refresh: vi.fn(), inspect: vi.fn(), log: vi.fn(),
}));
vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()), requireSession: stubs.session,
}));
vi.mock("@/server/settings/center", () => ({ logSetting: stubs.log }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://crm.example.test/" }) }));
vi.mock("@/server/wame/settings", async (original) => ({
  ...(await original<typeof import("@/server/wame/settings")>()),
  listWameInstances: stubs.list, setWameChannels: stubs.channels, removeWameInstance: stubs.remove,
  getWamePrivateConfig: stubs.config, refreshWameInstance: stubs.refresh, addWameInstance: stubs.add,
}));
vi.mock("@/server/wame/instance", async (original) => ({
  ...(await original<typeof import("@/server/wame/instance")>()), inspectWameInstance: stubs.inspect,
}));
import { GET, POST, PATCH, DELETE } from "@/app/api/settings/wame/route";
import { POST as reveal } from "@/app/api/settings/wame/webhook/route";
import { POST as check } from "@/app/api/settings/wame/check/route";
import { wameSettingsAccess } from "@/app/(app)/settings/wame/access";
import { settingsSections } from "@/lib/nav";

const org = crypto.randomUUID();
const id = crypto.randomUUID();
const key = "chave-de-teste";
const token = "url-privada";
const req = (method: string, body?: unknown, origin = "same-origin") => new Request("https://crm.example.test/api/settings/wame", {
  method, headers: { "Content-Type": "application/json", "sec-fetch-site": origin }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("WAME_ENABLED", undefined);
  vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "false");
  stubs.session.mockResolvedValue({ organizationId: org, userId: "tester", role: "owner" });
  stubs.log.mockResolvedValue(undefined);
  stubs.list.mockResolvedValue([{ id, name: "Loja", last4: "este", enabledChannels: [] }]);
  stubs.config.mockResolvedValue({ token, key });
  stubs.inspect.mockResolvedValue({ ok: true, connected: false, blocked: false, webhook: "disabled" });
  stubs.add.mockResolvedValue(true);
  stubs.channels.mockResolvedValue(true);
  stubs.refresh.mockResolvedValue(true);
  stubs.remove.mockResolvedValue(true);
});
afterEach(() => { vi.unstubAllEnvs(); });

it.each([undefined, "", "true"])("oferece a WAME em Canais sem consultar o provedor (WAME_ENABLED=%s)", async value => {
  vi.stubEnv("WAME_ENABLED", value);
  const admin = { organizationId: org, userId: "tester", role: "admin" };
  stubs.session.mockResolvedValue(admin);
  const access = wameSettingsAccess(admin);
  expect(access).toBe("manage");
  const menu = settingsSections({ wame: access === "manage" });
  expect(menu.find(s => s.title === "Canais")?.links).toContainEqual({ label: "WAME", href: "/settings/wame" });
  expect((await GET(req("GET"))).status).toBe(200);
  expect(stubs.list).toHaveBeenCalledWith(org);
  expect(stubs.inspect).not.toHaveBeenCalled();
  expect(stubs.channels).not.toHaveBeenCalled();
});

it("mantém os limites de acesso às instâncias mesmo com a WAME disponível por padrão", () => {
  const admin = { organizationId: org, userId: "tester", role: "admin" };
  expect(wameSettingsAccess(null)).toBeNull();
  expect(wameSettingsAccess({ ...admin, role: "member" })).toBeNull();
  const access = { memberId: "tester", confidential: false, policy: null };
  expect(wameSettingsAccess({ ...admin, access: { ...access, connectionLimited: true } })).toBeNull();
  expect(wameSettingsAccess({ ...admin, access: {
    ...access, policy: { scope: "all", triage: true, modules: { settings: "read" }, actions: [] },
  } })).toBe("read");
});

it.each(["false", "invalid"])("oculta a WAME e bloqueia a API com WAME_ENABLED=%s", async value => {
  vi.stubEnv("WAME_ENABLED", value);
  expect(wameSettingsAccess({ organizationId: org, userId: "tester", role: "owner" })).toBeNull();
  expect((await GET(req("GET"))).status).toBe(404);
  expect(stubs.list).not.toHaveBeenCalled();
});

it("protege todos os comandos quando o perfil é de atendente", async () => {
  stubs.session.mockResolvedValue({ organizationId: org, userId: "tester", role: "member" });
  for (const call of [POST, PATCH, DELETE, reveal, check, GET])
    expect((await call(req("POST", { id }))).status).toBe(403);
  expect(stubs.config).not.toHaveBeenCalled();
  expect(stubs.list).not.toHaveBeenCalled();
  expect(stubs.inspect).not.toHaveBeenCalled();
});

it("a empresa vem da sessão e somente a ação de revelar expõe a URL privada", async () => {
  const created = await POST(req("POST", { name: "Loja", key }));
  expect(stubs.add).toHaveBeenCalledWith(org, "Loja", key, expect.objectContaining({ ok: true }));
  expect(stubs.channels).not.toHaveBeenCalled();
  for (const result of [created, await GET(req("GET")), await check(req("POST", { id })),
      await PATCH(req("PATCH", { id, channels: ["telegram"] })), await DELETE(req("DELETE", { id }))]) {
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toContain("no-store");
    const body = await result.text();
    expect(body).not.toContain(key);
    expect(body).not.toContain(token);
  }
  expect(stubs.channels).toHaveBeenCalledWith(org, id, ["telegram"]);
  expect(stubs.remove).toHaveBeenCalledWith(org, id);
  const link = await reveal(req("POST", { id }));
  expect(stubs.config).toHaveBeenCalledWith(org, id);
  expect(link.headers.get("cache-control")).toContain("no-store");
  expect(await link.json()).toEqual({ url: "https://crm.example.test/api/webhooks/wame/" + token });
});

it("recusa origem externa, organização forçada, canal inválido e instâncias indisponíveis", async () => {
  expect((await reveal(req("POST", { id }, "cross-site"))).status).toBe(403);
  expect((await POST(req("POST", { name: "Loja", key, organizationId: "outra" }))).status).toBe(422);
  expect((await PATCH(req("PATCH", { id, channels: ["tiktok"] }))).status).toBe(422);
  expect(stubs.config).not.toHaveBeenCalled();
  expect(stubs.inspect).not.toHaveBeenCalled();
  stubs.config.mockResolvedValue(null);
  expect((await reveal(req("POST", { id }))).status).toBe(404);
  stubs.channels.mockResolvedValue(false);
  expect((await PATCH(req("PATCH", { id, channels: ["telegram"] }))).status).toBe(409);
});
