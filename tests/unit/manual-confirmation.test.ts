import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createChat } from "@/app/api/agenda/chat/route";
import { POST as createBooking } from "@/server/http/bookings";
import { DEFAULT_MEETING_NOTICES } from "@/lib/meeting-notices";

const mocks = vi.hoisted(() => ({
  chat: vi.fn(), booking: vi.fn(), settings: vi.fn(), sql: vi.fn(), smtp: vi.fn(), profile: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: async () => ({ organizationId: "org", userId: "user", role: "owner" }) }));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));
vi.mock("@/server/zernio/inbox-extra", () => ({ sameOriginWrite: () => true }));
vi.mock("@/server/agenda/connectors/google-credentials", () => ({ getGoogleCredentials: async () => true }));
vi.mock("@/server/agenda/settings", () => ({ getSettings: mocks.settings }));
vi.mock("@/server/agenda/service", () => ({ createSessionBooking: mocks.booking }));
vi.mock("@/server/inbox/queries", () => ({ getConversation: mocks.chat }));
vi.mock("@/server/mail/smtp", () => ({ smtpEnabled: mocks.smtp }));
vi.mock("@/server/agenda/meeting-address", () => ({ readMeetingAddress: mocks.profile }));
vi.mock("@/lib/db", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/db")>(),
  getDb: () => ({
    select() { return this; }, from() { return this; }, where() { return this; }, limit: async () => [{ name: "Pessoa" }],
  }),
  getSql: () => mocks.sql,
}));

const user = { organizationId: "org", userId: "user", role: "owner" };
const startUtc = "2030-01-02T12:00:00.000Z";
const direct = { conversation: { channel: "whatsapp" }, contact: { id: "ct", name: "Exemplo", waIdentity: "5511999999999" } };
const thread = { accountId: "box", thread: "msg", parent: "parent", proof: "x".repeat(64) };
const request = (path: string, body: object) => new Request("http://localhost/api/" + path, {
  method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" },
});
const chat = (patch: object) => createChat(request("agenda/chat", {
  action: "meet", startUtc, target: { conversationId: "chat" }, ...patch,
}));
const booking = (patch: object) => request("bookings", { kind: "session", startUtc, contactId: "ct", ...patch });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.chat.mockResolvedValue(direct);
  mocks.sql.mockResolvedValue([{ eligible: 1 }]);
  mocks.settings.mockResolvedValue({ connector: "google", timezone: "America/Sao_Paulo", meetingNotices: DEFAULT_MEETING_NOTICES });
  mocks.booking.mockImplementation(async input => ({
    booking: {
      id: "bk", scheduledAt: new Date(startUtc), durationMinutes: 30,
      noticeContext: input.noticeOrigin ? { origin: input.noticeOrigin } : null,
    },
    meetingLink: "https://example.org/call", linkPending: false, label: "Reunião",
  }));
});

describe("Solicitação manual de confirmação ao criar uma reunião", () => {
  it("preserva o convite manual como padrão, sem criar um aviso", async () => {
    const response = await chat({});
    expect(response.status).toBe(201);
    const payload = await response.json();
    expect(payload.inviteText).toContain("Convite para reunião");
    expect(payload.noticeQueued).toBeUndefined();
    expect(mocks.booking.mock.calls[0]?.[0].noticeOrigin).toBeUndefined();
    expect(mocks.smtp).not.toHaveBeenCalled();
  });

  it.each(["agenda", "inbox"])("guarda origem %s e omite segundo convite quando há confirmação automática", async origin => {
    const response = await chat({ origin, notifyCustomer: true, customerReminders: false });
    expect(response.status).toBe(201);
    const payload = await response.json();
    expect(payload.noticeQueued).toBe(true);
    expect(payload.inviteText).toBeUndefined();
    expect(mocks.booking).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      organizationId: "org", conversationId: "chat", noticeOrigin: origin, customerReminders: false,
    }));
  });

  it("não habilita confirmação automática para grupos, testes ou caixas externas", async () => {
    mocks.chat.mockResolvedValueOnce({ ...direct, contact: { ...direct.contact, waIdentity: "uazacct:team:123-456@g.us" } });
    expect((await chat({ notifyCustomer: true })).status).toBe(409);
    mocks.chat.mockResolvedValueOnce({ ...direct, conversation: { ...direct.conversation, isTest: true } });
    expect((await chat({ notifyCustomer: true })).status).toBe(409);
    expect((await chat({ notifyCustomer: true, target: thread })).status).toBe(422);
    expect(mocks.booking).not.toHaveBeenCalled();
  });

  it("deixa a reserva manual disponível quando os canais automáticos estão desligados", async () => {
    mocks.settings.mockResolvedValue({ connector: "google", timezone: "America/Sao_Paulo",
      meetingNotices: { email: false, chat: false } });
    expect((await chat({ notifyCustomer: true })).status).toBe(409);
    expect(mocks.booking).not.toHaveBeenCalled();
    expect((await chat({})).status).toBe(201);
  });

  it("exige SMTP e e-mail válido no contato para avisos sem conversa", async () => {
    mocks.smtp.mockResolvedValueOnce(false).mockResolvedValue(true);
    mocks.profile.mockResolvedValueOnce("inválido").mockResolvedValueOnce("contato@example.org");
    expect((await createBooking(user, booking({ notifyCustomer: true }))).status).toBe(409);
    expect(mocks.profile).not.toHaveBeenCalled();
    expect((await createBooking(user, booking({ notifyCustomer: true }))).status).toBe(409);
    expect(mocks.booking).not.toHaveBeenCalled();
    const response = await createBooking(user, booking({ notifyCustomer: true }));
    expect(response.status).toBe(201);
    expect((await response.json()).noticeQueued).toBe(true);
    expect(mocks.profile).toHaveBeenCalledWith("org", "ct");
    expect(mocks.booking).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ noticeOrigin: "agenda" }));
  });

  it("recusa automação para contato inelegível ou chave de integração de operação", async () => {
    const apiKey = { ...user, integrationScopes: ["operate"] };
    expect((await createBooking(apiKey, booking({ notifyCustomer: true }))).status).toBe(403);
    expect(mocks.sql).not.toHaveBeenCalled();
    mocks.sql.mockResolvedValue([]);
    expect((await createBooking(user, booking({ notifyCustomer: true }))).status).toBe(422);
    expect(mocks.sql).toHaveBeenCalledWith(expect.anything(), "org", "ct", null, null);
    expect(mocks.booking).not.toHaveBeenCalled();
  });
  it.each([
    { scopes: ["operate"], allowed: false },
    { scopes: ["operate", "send", "modules", "calendar:operate"], allowed: false },
    { scopes: ["operate", "send", "modules", "calendar:operate", "inbox:operate"], allowed: true },
  ])("aplica permissões da chave aos lembretes mesmo sem confirmação ($scopes)", async ({ scopes, allowed }) => {
    const apiKey = { ...user, integrationScopes: scopes };
    const result = await createBooking(apiKey, booking({ customerReminders: true, conversationId: "chat" }));
    expect(result.status).toBe(201);
    expect(mocks.booking).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ customerReminders: allowed }));
  });
});
