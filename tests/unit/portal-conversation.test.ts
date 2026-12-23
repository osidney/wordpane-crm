import { beforeEach, expect, it, vi } from "vitest";
import { portalIntent, accessState } from "@/lib/portal-conversation";
import { portalGuidance } from "@/server/ai/portal-guidance";
import {
  invitation,
  inviteFromChat,
  mayInvite,
  portalCard,
} from "@/server/customer-portal/conversation";
const f = vi.hoisted(() => ({
  sql: vi.fn(),
  send: vi.fn(),
  smtp: vi.fn(),
  profile: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  getSql: () =>
    Object.assign(f.sql, {
      begin: (run: (sql: unknown) => unknown) => run(f.sql),
    }),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL: "https://crm.example.test" }),
}));
vi.mock("@/server/mail/smtp", () => ({
  smtpEnabled: f.smtp,
  sendAccountEmail: f.send,
}));
vi.mock("@/server/contact-profile", () => ({
  contactProfileDetail: f.profile,
}));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: vi.fn() }));
const owner = { organizationId: "o", userId: "u", role: "owner" };
const email = "teste@empresa.test";
const payload = {
  contactId: "c",
  email,
  role: "support",
  action: "create",
  verified: true,
} as const;
const row = {
  id: "c",
  identity: "5511999999999",
  last: "Como vejo meus boletos?",
};
beforeEach(() => {
  vi.resetAllMocks();
  f.smtp.mockResolvedValue(true);
  f.send.mockResolvedValue(true);
  f.profile.mockReturnValue({ profile: { email } });
  f.sql.mockImplementation(([q]: string[]) => {
    if (q?.includes("select c.id,c.name")) return [row];
    if (q?.includes("insert into customer_portal_member")) return [{ id: "m" }];
    return [];
  });
});
it("separa o interesse de autorização e não sugere acesso gerencial", () => {
  expect(portalIntent("Onde vejo meus boletos?")).toBe("finance");
  expect(portalIntent("Como abrir um chamado?")).toBe("support");
  expect(portalIntent("Quero acessar meu contrato")).toBe("access");
  expect(portalIntent("Não quero acessar o portal")).toBeNull();
  expect(portalIntent("Qual o valor do plano?")).toBeNull();
  expect(invitation.safeParse({ ...payload, verified: false }).success).toBe(
    false,
  );
  expect(invitation.safeParse({ ...payload, role: "admin" }).success).toBe(
    false,
  );
});
it("impede atendentes e escopos restritos de conceder acesso", () => {
  expect(mayInvite(owner)).toBe(true);
  expect(mayInvite({ ...owner, role: "member" })).toBe(false);
  expect(
    mayInvite({
      ...owner,
      role: "admin",
      access: {
        memberId: "m",
        confidential: true,
        connectionLimited: true,
        policy: null,
      },
    }),
  ).toBe(false);
});
it("não substitui permissões, reativações ou vínculos de outro contato", () => {
  expect(accessState(null)).toEqual({ status: "missing", role: null });
  for (const [active, same] of [
    [false, true],
    [true, false],
  ] as const) {
    expect(accessState(email, { active, same, role: "manager" })).toEqual({
      status: "review",
      role: null,
    });
  }
  expect(
    accessState(email, { active: true, same: true, role: "finance" }),
  ).toEqual({ status: "active", role: "finance" });
});
it("lê o perfil do próprio contato e propõe revisão sem conceder acesso", async () => {
  expect(await portalCard("o", "t")).toMatchObject({
    email,
    intent: "finance",
    status: "available",
    role: null,
  });
  expect(f.send).not.toHaveBeenCalled();
});
it("bloqueia grupos inclusive em instalações com várias contas", async () => {
  f.sql.mockImplementation(([q]: string[]) =>
    q?.includes("select c.id")
      ? [{ ...row, identity: "uazacct:x:123-456@g.us" }]
      : [],
  );
  expect(await portalCard("o", "t")).toBeNull();
  expect(await inviteFromChat(owner, "t", payload)).toBeNull();
  expect(f.profile).not.toHaveBeenCalled();
});
it("bloqueia troca de destinatário, contato ou perfil durante a revisão", async () => {
  expect(
    await inviteFromChat(owner, "t", {
      ...payload,
      email: "outro@empresa.test",
    }),
  ).toBeNull();
  expect(
    await inviteFromChat(owner, "t", { ...payload, contactId: "outro" }),
  ).toBeNull();
  f.sql.mockImplementation(([q]: string[]) =>
    q?.includes("select c.id")
      ? [row]
      : q?.includes("select id, contact_id")
        ? [{ same: true, active: true, role: "support", id: "m" }]
        : [],
  );
  expect(await inviteFromChat(owner, "t", payload)).toBeNull();
  expect(
    await inviteFromChat(owner, "t", {
      ...payload,
      action: "resend",
      role: "manager",
    }),
  ).toBeNull();
  expect(f.send).not.toHaveBeenCalled();
  expect(
    await inviteFromChat(owner, "t", { ...payload, action: "resend" }),
  ).toEqual({ delivered: true });
  expect(
    f.sql.mock.calls.some(([q]) =>
      q[0].includes("insert into customer_portal_member"),
    ),
  ).toBe(false);
});
it("não envia por conflito de criação concorrente nem com SMTP desligado", async () => {
  f.smtp.mockResolvedValueOnce(false);
  expect(await inviteFromChat(owner, "t", payload)).toBeNull();
  expect(f.sql).not.toHaveBeenCalled();
  f.sql.mockImplementation(([q]: string[]) =>
    q?.includes("select c.id") ? [row] : [],
  );
  expect(await inviteFromChat(owner, "t", payload)).toBeNull();
  expect(f.send).not.toHaveBeenCalled();
});
it.each([true, false])(
  "registra criação e resultado do envio por e-mail (%s)",
  async (sent) => {
    f.send.mockResolvedValue(sent);
    expect(await inviteFromChat(owner, "t", payload)).toEqual({
      delivered: sent,
    });
    expect(f.send).toHaveBeenCalledWith({
      kind: "portalInvite",
      org: "o",
      to: email,
      name: "",
      url: "https://crm.example.test/portal",
    });
    expect(
      f.sql.mock.calls.filter(([q]) =>
        q[0].includes("insert into crm_settings_activity"),
      ),
    ).toHaveLength(2);
  },
);
it("orienta agentes sem expor e-mail, alterar o CRM nem convidar", async () => {
  expect(await portalGuidance("o", "t", "Olá")).toBe("");
  expect(f.sql).not.toHaveBeenCalled();
  f.sql.mockResolvedValueOnce([
    { wa_identity: "5511999999999", active: true, email },
  ]);
  const guidance = await portalGuidance("o", "t", "Como acessar o portal?");
  expect(guidance).toContain("https://crm.example.test/portal");
  expect(guidance).not.toContain(email);
  f.sql.mockResolvedValueOnce([
    { wa_identity: "5511999999999", active: false },
  ]);
  expect(await portalGuidance("o", "t", "Como acessar o portal?")).toContain(
    "Revisar convite",
  );
  expect(f.send).not.toHaveBeenCalled();
});
