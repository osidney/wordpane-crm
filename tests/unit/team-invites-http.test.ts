import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resetRateLimit } from "@/lib/rate-limit";
import { POST as accept } from "@/app/api/team-invitations/accept/route";
import { POST as preview } from "@/app/api/team-invitations/preview/route";
import { POST as create, DELETE as revoke, GET as list } from "@/app/api/settings/team/invitations/route";
import { POST as enroll } from "@/app/api/settings/team/route";
import { InvitationError } from "@/server/team-invites/service";

const mocks = vi.hoisted(() => ({
  createTeamAccount: vi.fn(),
  acceptInvitation: vi.fn(),
  previewInvitation: vi.fn(),
  issueInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
  listInvitations: vi.fn(),
  smtpEnabled: vi.fn(),
  sendAccountEmail: vi.fn(),
  requestPasswordReset: vi.fn(),
  role: "owner",
}));
vi.mock("@/lib/auth", () => ({ getAuth: () => ({ api: { requestPasswordReset: mocks.requestPasswordReset } }) }));
vi.mock("@/server/mail/smtp", () => ({ smtpEnabled: mocks.smtpEnabled, sendAccountEmail: mocks.sendAccountEmail }));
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
const identity = { name: "Ana Silva", email: "ana@example.com" };
const assignment = { profileId: "support", profileVersion: 1, groups: [], connections: [] };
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
  mocks.smtpEnabled.mockResolvedValue(false);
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
  expect((await enroll(request({ ...identity, assignment, password: payload.password }))).status).toBe(403);
  expect(mocks.createTeamAccount).not.toHaveBeenCalled();
  expect(mocks.listInvitations).not.toHaveBeenCalled();
});

it("atribui o perfil na emissão, nunca na prévia, reemissão ou aceite público", async () => {
  mocks.issueInvitation.mockResolvedValueOnce({ url: origin + "/convite#" + token });
  expect((await create(request({ ...identity, assignment }))).status).toBe(201);
  expect(mocks.issueInvitation).toHaveBeenCalledWith({ role: "owner" }, { ...identity, assignment });
  expect((await create(request({ id: "1ec5a1ff-6bb3-4d31-a525-553730c021f2", assignment }))).status).toBe(422);
  expect((await preview(request({ token, assignment }))).status).toBe(422);
  expect((await accept(request({ ...payload, assignment }))).status).toBe(422);
  expect(mocks.acceptInvitation).not.toHaveBeenCalled();
});

it("recusa políticas livres e perfis incompletos sem recorrer ao padrão antigo", async () => {
  for (const extra of [{ role: "admin" }, { assignment: null }, { assignment: { profileId: "admin" } },
    { assignment: { ...assignment, profileId: "owner" } }, { assignment: { ...assignment, policy: {} } }]) {
    for (const route of [create, enroll]) expect((await route(request({ ...identity, ...extra }))).status).toBe(422);
  }
  expect(mocks.createTeamAccount).not.toHaveBeenCalled();
  expect(mocks.issueInvitation).not.toHaveBeenCalled();
});

it("não cria contas por e-mail sem SMTP e não vaza senha nem sessão no cadastro manual", async () => {
  const command = { ...identity, assignment };
  expect((await enroll(request(command))).status).toBe(409);
  expect(mocks.createTeamAccount).not.toHaveBeenCalled();
  const manual = { ...command, password: payload.password };
  const response = await enroll(request(manual));
  expect(response.status).toBe(201);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(response.headers.has("set-cookie")).toBe(false);
  expect(await response.json()).toEqual({ ok: true, delivery: "disabled" });
  expect(mocks.createTeamAccount).toHaveBeenCalledWith({ role: "owner" }, manual);
  expect(mocks.requestPasswordReset).not.toHaveBeenCalled();
});

it("mantém a confirmação de administrador no envio SMTP mesmo quando a entrega falha", async () => {
  mocks.smtpEnabled.mockResolvedValue(true);
  mocks.createTeamAccount.mockResolvedValueOnce("new-user");
  mocks.requestPasswordReset.mockRejectedValueOnce(new Error("sem conexão"));
  const command = { ...identity, assignment: { ...assignment, profileId: "admin", confirmAdmin: true } };
  const response = await enroll(request(command));
  expect(mocks.createTeamAccount).toHaveBeenCalledWith({ role: "owner" }, command);
  expect(mocks.requestPasswordReset).toHaveBeenCalledWith({ body: { email: identity.email } });
  expect(await response.json()).toEqual({ ok: true, delivery: "failed" });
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
