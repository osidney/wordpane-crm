import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/inbox/quick-contact/route";

const api = vi.hoisted(() => ({
  allowed: vi.fn(), lookup: vi.fn(), existing: vi.fn(), access: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  withAuth: (handler: (session: object, req: Request) => Promise<Response>) =>
    (req: Request) => handler({ organizationId: "org" }, req),
  parseBody: async (req: Request) => ({ ok: true, data: await req.json() }),
  apiError: (status: number) => new Response(null, { status }),
}));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: () => true }));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
vi.mock("@/server/channels/enabled", () => ({ enabledChannelsForOrg: () => new Set(["whatsapp"]) }));
vi.mock("@/server/channels/connection-access", () => ({ connectionAllowed: api.allowed }));
vi.mock("@/server/contact-profile", () => ({ lockMatchingNumber: api.existing }));
vi.mock("@/server/access/scope", () => ({ canReadContact: () => false }));
vi.mock("@/server/uazapi/settings", () => ({ uazCredentials: api.access }));
vi.mock("@/server/uazapi/client", () => ({ uazRequest: api.lookup }));
vi.mock("@/server/whatsapp/credentials", () => ({ getCredentialsByOrg: () => ({ status: "connected" }) }));
vi.mock("@/lib/db", () => ({ getDb: () => ({ transaction: (fn: () => unknown) => fn() }) }));

function check() {
  const req = new Request("https://example.test/api/inbox/quick-contact", {
    method: "POST", body: JSON.stringify({ phone: "5551999990000", key: "principal" }),
  });
  return (POST as unknown as (req: Request) => Promise<Response>)(req);
}

describe("Consulta da nova conversa", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.access.mockResolvedValue({ connected: true });
    api.allowed.mockResolvedValue(true);
  });

  it("prioriza o nome do perfil", async () => {
    api.lookup.mockResolvedValue({ wa_name: "  Mariana ", name: "Outro" });
    expect(await (await check()).json()).toEqual({ name: "Mariana" });
  });

  it("permite continuar pelo número se a consulta expirar", async () => {
    api.lookup.mockRejectedValue(new Error("timeout"));
    expect(await (await check()).json()).toEqual({ name: "" });
  });

  it("dispensa a consulta à Uazapi no canal oficial", async () => {
    api.access.mockResolvedValue(null);
    expect(await (await check()).json()).toEqual({ name: "" });
    expect(api.lookup).not.toHaveBeenCalled();
  });

  it("não consulta contatos de uma conexão restrita", async () => {
    api.allowed.mockResolvedValue(false);
    expect((await check()).status).toBe(403);
    expect(api.existing).not.toHaveBeenCalled();
    expect(api.lookup).not.toHaveBeenCalled();
  });

  it("preserva o sigilo de um contato fora do escopo", async () => {
    api.existing.mockResolvedValue({ id: "private", name: "Restrito" });
    expect((await check()).status).toBe(409);
    expect(api.lookup).not.toHaveBeenCalled();
  });
});
