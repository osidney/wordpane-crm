import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resetRateLimit } from "@/lib/rate-limit";
import { POST as accept } from "@/app/api/team-invitations/accept/route";
import { POST as preview } from "@/app/api/team-invitations/preview/route";
import { POST as create, DELETE as revoke, GET as list } from "@/app/api/settings/team/invitations/route";
import { InvitationError } from "@/server/team-invites/service";

const mocks = vi.hoisted(() => ({
  acceptInvitation: vi.fn(),
  previewInvitation: vi.fn(),
  issueInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
  listInvitations: vi.fn(),
  role: "owner",
}));
vi.mock("@/server/team-invites/service", async importActual => ({
  ...await importActual<typeof import("@/server/team-invites/service")>(),
  ...mocks,
}));
vi.mock("@/lib/api", async importActual => ({
  ...await importActual<typeof import("@/lib/api")>(),
  withAuth: (handler: (session: { role: string }, req: Request) => Promise<Response>) =>
    (req: Request) => handler({ role: mocks.role }, req),
}));

const origin = "https://crm.example.org";
const token = "K".repeat(43);
const payload = { token, name: "  Ana Silva  ", email: "  Ana@Example.com ", password: "senha-segura" };
function request(data: unknown, expectedOrigin = origin) {
  return new Request(origin + "/api/team-invitations/accept", {
    method: "POST",
    headers: { Origin: expectedOrigin, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
beforeEach(() => {
  vi.stubEnv("APP_BASE_URL", origin);
  mocks.role = "owner";
  vi.clearAllMocks();
  resetRateLimit();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetRateLimit();
});

it("bloqueia escrita de outra origem, inclusive nas rotas sem sessão", async () => {
  for (const route of [preview, accept, create, revoke]) {
    const response = await route(request(payload, "https://fora.example.org"));
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  }
});

it("restringe listagem, criação e revogação ao proprietário", async () => {
  mocks.role = "admin";
  for (const route of [list, create, revoke]) expect((await route(request({}))).status).toBe(403);
  expect(mocks.listInvitations).not.toHaveBeenCalled();
});

it("valida o convite sem aceitar parâmetros de acesso, papel ou conta escolhidos pelo cliente", async () => {
  for (const extra of [{ token: "curto" }, { name: " " }, { email: "a" }, { password: "1" },
    { userId: "outro" }, { organizationId: "outra" }, { role: "owner" }, { emailVerified: true }]) {
    expect((await accept(request({ ...payload, ...extra }))).status).toBe(422);
  }
  expect(mocks.acceptInvitation).not.toHaveBeenCalled();
});

it("normaliza nome e e-mail e não devolve senha, token ou sessão ao registrar", async () => {
  const response = await accept(request(payload));
  expect(mocks.acceptInvitation).toHaveBeenCalledWith({ ...payload, name: "Ana Silva", email: "ana@example.com" });
  expect(await response.json()).toEqual({ ok: true });
  expect(response.headers.has("set-cookie")).toBe(false);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
});

it("separa limites de prévia e aceite, preservando os erros conhecidos sem expor detalhes internos", async () => {
  mocks.acceptInvitation.mockRejectedValue(new InvitationError(410, "invalid_invitation", "Convite inválido"));
  for (let i = 0; i < 10; i++) expect((await accept(request(payload))).status).toBe(410);
  expect((await accept(request(payload))).status).toBe(429);
  expect(mocks.acceptInvitation).toHaveBeenCalledTimes(10);
  mocks.previewInvitation.mockRejectedValueOnce(new Error(token));
  const response = await preview(request({ token }));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain(token);
});
