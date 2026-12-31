import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { meetingMessage } from "@/server/agenda/meeting-message";
import { sendText } from "@/server/inbox/send";

const mocks = vi.hoisted(() => ({
  rows: vi.fn(),
  values: vi.fn((message: unknown) => ({ returning: async () => [message] })),
  wame: vi.fn(async () => ({ ok: true, id: "wame-id" })),
}));

// Usamos o sendText e o cliente Uazapi reais, substituindo a rede, o banco e os demais canais.
vi.mock("@/lib/db", async () => ({
  schema: await import("@/lib/db/schema"),
  getDb() {
    const query = {
      select: () => query, from: () => query, innerJoin: () => query,
      where: () => query, limit: mocks.rows,
      insert: () => query, values: mocks.values,
      update: () => query, set: () => query,
    };
    return query;
  },
}));
vi.mock("@/server/uazapi/settings", () => ({
  uazCredentials: async () => ({ connected: true, token: "mock", baseUrl: "https://mock.uazapi.com" }),
}));
vi.mock("@/server/uazapi/receipts", () => ({ applyUazReceipt: vi.fn() }));
vi.mock("@/server/wame/settings", () => ({ getWameAccess: async () => ({ confirmed: true, key: "test" }) }));
vi.mock("@/server/wame/outbound", () => ({ sendWameText: mocks.wame }));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/server/inbox/ingest", () => ({ serializeMessage: (message: unknown) => message }));
vi.mock("@/server/whatsapp/credentials", () => ({}));
vi.mock("@/lib/meta/client", () => ({}));
vi.mock("@/server/instagram/send", () => ({}));
vi.mock("@/server/messenger/send", () => ({}));
vi.mock("@/server/tiktok/send", () => ({}));

const number = "5511999990000";
const url = "https://meet.example.org/a";
const change = "https://agenda.example.org/reagendar";
const cancel = "https://agenda.example.org/cancelar";
const invitation = meetingMessage({
  kind: "confirmed", org: "org", bookingId: "booking", name: "Contato", title: "Apresentação",
  host: "Equipe", start: new Date("2027-01-11T13:00:00Z"), minutes: 30,
  timezone: "America/Sao_Paulo", sequence: 0, includeIcs: true,
  meetingLink: url, rescheduleUrl: change, cancelUrl: cancel,
}, { buttons: true, reminderMinutes: 0 });
const input = {
  organizationId: "org", conversationId: "cv", automated: true,
  text: invitation.text, meetingButtons: invitation.buttons,
};
const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
function conversation(waIdentity: string) {
  return [{
    conversation: { id: "cv", organizationId: "org", channel: "whatsapp", lastInboundAt: new Date() },
    contact: { organizationId: "org", channel: "whatsapp", phone: number, waIdentity },
  }];
}
function calls() {
  return request.mock.calls.map(([url, init]) => ({
    url, body: JSON.parse(String(init.body)),
  }));
}

describe("Envio de reuniões na conversa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rows.mockResolvedValue(conversation(number));
    request.mockReset().mockImplementation(async () => Response.json({ messageid: "out" }));
    vi.stubGlobal("fetch", request);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("envia os links nos botões Uazapi e mantém o texto do histórico sem URLs", async () => {
    await sendText(input);
    const body = invitation.buttons!.text;
    expect(body).not.toMatch(/https?:/);
    expect(calls()).toEqual([{
      url: "https://mock.uazapi.com/send/menu",
      body: { number, type: "button", text: body, choices: [
        "Entrar na reunião|url:" + url, "Reagendar|url:" + change, "Cancelar reunião|url:" + cancel,
      ] },
    }]);
    expect(mocks.values).toHaveBeenCalledTimes(1);
    expect(mocks.values).toHaveBeenCalledWith(expect.objectContaining({
      text: body, interactivePreview: invitation.buttons, status: "sent", waMessageId: "uaz:org:out",
    }));
  });

  it.each([400, 404, 405, 415, 422])("revalida e envia texto uma única vez após recusa HTTP %i", async status => {
    request.mockResolvedValueOnce(new Response(null, { status }));
    const beforeSend = vi.fn(async () => {});
    await sendText({ ...input, beforeSend });
    expect(beforeSend).toHaveBeenCalledTimes(2);
    expect(calls()).toEqual([
      { url: "https://mock.uazapi.com/send/menu", body: expect.any(Object) },
      { url: "https://mock.uazapi.com/send/text", body: { number, text: invitation.text } },
    ]);
    expect(invitation.text).toContain(url);
    expect(mocks.values).toHaveBeenCalledTimes(1);
    expect(mocks.values).toHaveBeenCalledWith(expect.objectContaining({
      text: invitation.text, interactivePreview: null, status: "sent",
    }));
  });

  it("interrompe o texto alternativo se o agendamento mudou depois da recusa", async () => {
    request.mockResolvedValueOnce(new Response(null, { status: 422 }));
    const beforeSend = vi.fn<() => Promise<void>>()
      .mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("reagendada"));
    await expect(sendText({ ...input, beforeSend })).rejects.toThrow("reagendada");
    expect(request).toHaveBeenCalledTimes(1);
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it.each([401, 403, 408, 429, 500, 502, 504])("não repete após HTTP %i", async status => {
    request.mockResolvedValueOnce(new Response(null, { status }));
    await expect(sendText(input)).rejects.toMatchObject({ name: "SendError", buttonRejected: false });
    expect(request).toHaveBeenCalledTimes(1);
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it.each(["timeout", "sem ID"])("não reenvia quando a entrega é incerta (%s)", async reason => {
    if (reason === "timeout") request.mockRejectedValueOnce(new DOMException("Timeout", "TimeoutError"));
    else request.mockResolvedValueOnce(Response.json({ status: "accepted" }));
    await expect(sendText(input)).rejects.toMatchObject({ code: "meta_unavailable" });
    expect(request).toHaveBeenCalledTimes(1);
    expect(mocks.values).not.toHaveBeenCalled();
  });

  it("preserva o texto completo e os links no WhatsApp via WAME, sem usar Uazapi", async () => {
    mocks.rows.mockResolvedValue(conversation("wame:canal:whatsapp:" + number));
    await sendText(input);
    expect(request).not.toHaveBeenCalled();
    expect(mocks.wame).toHaveBeenCalledExactlyOnceWith("test", "whatsapp", number, invitation.text);
    expect(mocks.values).toHaveBeenCalledWith(expect.objectContaining({
      text: invitation.text, interactivePreview: null,
    }));
  });
});
