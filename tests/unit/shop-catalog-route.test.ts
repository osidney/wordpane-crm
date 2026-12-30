import { afterEach, beforeEach, expect, it, vi } from "vitest";

const stub = vi.hoisted(() => ({
  session: vi.fn(), enabled: vi.fn(), list: vi.fn(), save: vi.fn(), claim: vi.fn(),
  sync: vi.fn(), after: vi.fn(), log: vi.fn(),
}));

vi.mock("@/lib/auth/session", async original => ({
  ...await original<typeof import("@/lib/auth/session")>(), requireSession: stub.session,
}));
vi.mock("@/server/settings/center", () => ({logSetting:stub.log}));
vi.mock("@/server/shop-orders/service", () => ({shopOrdersEnabled:stub.enabled}));
vi.mock("@/server/shop-orders/catalog-settings", async original => ({
  ...await original<typeof import("@/server/shop-orders/catalog-settings")>(),
  listCatalogSettings:stub.list, saveCatalogSettings:stub.save,
}));
vi.mock("@/server/shop-orders/catalog-sync", () => ({claimCatalogSync:stub.claim, runCatalogSync:stub.sync}));
vi.mock("next/server", () => ({after:stub.after}));

import { GET, PATCH, POST } from "@/app/api/settings/shop-catalog/route";

const org = crypto.randomUUID(), connectionId = crypto.randomUUID();
const origin = "https://crm.example.test";
const owner = {role:"owner", organizationId:org, userId:"user"};
const request = (method: string, body?: unknown, source = origin) => new Request(origin+"/api/settings/shop-catalog", {
  method, headers:{origin:source, "content-type":"application/json"}, body:JSON.stringify(body),
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_BASE_URL",origin);
  vi.stubEnv("CRM_STRICT_BROWSER_AUTH","false");
  stub.session.mockResolvedValue(owner);
  stub.enabled.mockResolvedValue(true);
  stub.list.mockResolvedValue([{id:connectionId, enabled:true}]);
  stub.save.mockResolvedValue({refresh:true});
  stub.claim.mockResolvedValue({credentials:"cifra-de-teste"});
  stub.log.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); });

it("protege consultas e comandos de catálogo por perfil, módulo e origem", async () => {
  stub.session.mockResolvedValue({...owner,role:"member"});
  expect((await GET(request("GET"))).status).toBe(403);
  stub.session.mockResolvedValue(owner);
  expect((await POST(request("POST",{connectionId},"https://outra.example.test"))).status).toBe(403);
  stub.enabled.mockResolvedValue(false);
  expect((await PATCH(request("PATCH",{connectionId, enabled:true}))).status).toBe(404);
  expect(stub.list).not.toHaveBeenCalled();
  expect(stub.save).not.toHaveBeenCalled();
  expect(stub.claim).not.toHaveBeenCalled();
});

it("recusa configuração da IA por administrador sem acesso ao agente", async () => {
  stub.session.mockResolvedValue({...owner,role:"admin",access:{
    memberId:"admin",confidential:false,
    policy:{scope:"all",triage:true,modules:{settings:"operate",inbox:"operate"},actions:[]},
  }});
  expect((await PATCH(request("PATCH",{connectionId,enabled:true,aiEnabled:true}))).status).toBe(403);
  expect(stub.save).not.toHaveBeenCalled();
});

it("usa a conta da sessão e responde sem credenciais antes da sincronização", async () => {
  const credentials = {clientId:"id-do-produtor",clientSecret:"segredo-de-teste"};
  const input = {connectionId,enabled:true,credentials};
  expect((await PATCH(request("PATCH",{...input,organizationId:"outra"}))).status).toBe(422);
  const response = await PATCH(request("PATCH",input));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ connections:[{id:connectionId,enabled:true}] });
  expect(stub.save).toHaveBeenCalledExactlyOnceWith(org,input);
  expect(stub.claim).toHaveBeenCalledExactlyOnceWith({orgId:org,connectionId});
  expect(stub.after).toHaveBeenCalledOnce();
  expect(stub.sync).not.toHaveBeenCalled();
});

it("rejeita conexão alheia e não cria uma segunda sincronização simultânea", async () => {
  stub.save.mockResolvedValue(null);
  expect((await PATCH(request("PATCH",{connectionId,enabled:true}))).status).toBe(404);
  stub.claim.mockResolvedValue(undefined);
  expect((await POST(request("POST",{connectionId}))).status).toBe(409);
  expect(stub.claim).toHaveBeenCalledExactlyOnceWith({orgId:org,connectionId});
  expect(stub.after).not.toHaveBeenCalled();
});
