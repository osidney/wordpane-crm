import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/email-marketing/audience/route";
const fixture = vi.hoisted(() => ({
  session: { organizationId: "org", role: "owner", userId: "operator" },
  sameOrigin: true,
  access: true,
  restricted: false,
  index: vi.fn(async () => ({ lists: [], labels: [] })),
  grant: vi.fn(async () => undefined),
  detail: vi.fn(async () => ({ events: [] })),
}));
vi.mock("@/lib/api", async (actual) => ({
  ...(await actual<typeof import("@/lib/api")>()),
  withAuth: (handler: (s: unknown, r: Request) => Promise<Response>) => (r: Request) =>
    handler(fixture.session, r),
}));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => fixture.sameOrigin }));
vi.mock("@/server/email-marketing/access", () => ({ hasEmailMarketing: () => fixture.access, marketingPermissions: () => ({ edit: true, analyze: true }) }));
vi.mock("@/lib/auth/crm-access", () => ({
  canUseModule: () => true,
  needsConversationFilter: () => fixture.restricted,
}));
vi.mock("@/server/email-marketing/audience", () => ({
  audienceIndex: fixture.index,
  setConsent: fixture.grant,
  audienceDetail: fixture.detail,
}));
const url = "http://localhost/api/email-marketing/audience";
const post = (v: object) => POST(new Request(url, { method: "POST", body: JSON.stringify(v) }));
const req = {
  op: "grant",
  email: "Nome@Example.com",
  contactId: "ct",
  evidence: { source: "Ficha de inscrição", date: "2025-01-01", confirmed: true },
};
describe("Autorização de público de e-mail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fixture.access = true;
    fixture.sameOrigin = true;
    fixture.restricted = false;
  });
  it("nega consulta e alteração quando o escopo é limitado ou o perfil não tem acesso ao módulo", async () => {
    fixture.restricted = true;
    expect((await GET(new Request(url))).status).toBe(403);
    expect((await post(req)).status).toBe(403);
    fixture.restricted = false;
    fixture.access = false;
    expect((await GET(new Request(url))).status).toBe(403);
    expect((await post(req)).status).toBe(403);
    expect(fixture.index).not.toHaveBeenCalled();
    expect(fixture.grant).not.toHaveBeenCalled();
  });
  it("nega escrita fora da origem e opt-in sem evidência", async () => {
    fixture.sameOrigin = false;
    expect((await post(req)).status).toBe(403);
    fixture.sameOrigin = true;
    expect((await post({ ...req, evidence: null })).status).toBe(422);
    expect(fixture.grant).not.toHaveBeenCalled();
  });
  it("ignora empresa e usuário no corpo, normaliza o endereço e desativa cache", async () => {
    const response = await post({ ...req, organizationId: "other", userId: "wrong" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(fixture.grant).toHaveBeenCalledWith("org", "operator", { ...req, email: "nome@example.com" });
    expect(fixture.detail).toHaveBeenCalledWith("org", "ct", true, true);
  });
});
