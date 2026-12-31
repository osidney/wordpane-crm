import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as history, POST as sales } from "@/app/api/sales-tools/route";
import { POST as chat } from "@/app/api/agenda/chat/route";
import { POST as campaigns } from "@/app/api/campaigns/route";
import { validateContent } from "@/server/campaigns/service";
import { emptySegment } from "@/lib/wa-campaign";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), settings: vi.fn(), google: vi.fn(), sql: vi.fn(),
  active: vi.fn(), link: vi.fn(), conversation: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.session }));
vi.mock("@/server/sales/shares", () => ({ shareUrl: mocks.link }));
vi.mock("@/server/agenda/settings", () => ({ getSettings: mocks.settings }));
vi.mock("@/server/agenda/module-active", () => ({ calendarModuleActive: mocks.active }));
vi.mock("@/server/agenda/connectors/google-credentials", () => ({ getGoogleCredentials: mocks.google }));
vi.mock("@/server/zernio/inbox-extra", () => ({ sameOriginWrite: () => true }));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
vi.mock("@/server/inbox/queries", () => ({ getConversation: mocks.conversation }));
vi.mock("@/lib/db", async original => ({
  ...await original<typeof import("@/lib/db")>(),
  getSql: () => Object.assign(mocks.sql, { begin: (fn: (tx: typeof mocks.sql) => unknown) => fn(mocks.sql) }),
}));

const request = (path: string, data: object) => new Request("http://localhost/api/" + path, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data),
});
const clickSales = () => sales(request("sales-tools", {
  action: "booking", lead: "lead", conversation: "chat", title: "Atendimento",
}));
const clickGroup = () => chat(request("agenda/chat", {
  action: "group-link", target: { conversationId: "group" }, title: "Reunião do grupo",
}));
const shares = [
  { id: "g", kind: "booking", booking_details: "" },
  { id: "p", kind: "proposal", booking_details: null },
  { id: "n", kind: "booking", booking_details: 'agent:{"bookingConnector":"enlace-fijo"}' },
  { id: "a", kind: "booking", booking_details: 'agent:{"bookingCount":3}' },
  { id: "x", kind: "booking", booking_details: "agent:entrada inválida" },
];
const load = async () => {
  mocks.sql.mockResolvedValueOnce(shares);
  const response = await history(new Request("http://localhost/api/sales-tools?lead=lead"));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return (await response.json()).shares;
};
function profile(calendar: "read" | "operate") {
  mocks.session.mockResolvedValue({
    role: "member", userId: "user", organizationId: "org",
    access: { memberId: "member", policy: { scope: "all", triage: true,
      modules: { pipeline: "operate", campaigns: "operate", inbox: "operate", calendar }, actions: ["launchCampaigns"] } },
  });
}
const booking = { kind: "text", actions: false, body: "Escolha um horário", booking: true } as const;
const spec = { name: "Exemplo", sender: "uaz:principal", filters: emptySegment, hours: 12,
  first: { ...booking, booking: false }, alternatives: [{ quantity: 1, message: booking }], follow: null };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AGENDA", "on");
  vi.stubEnv("STRICT_BROWSER_AUTH", "false");
  profile("operate");
  mocks.settings.mockResolvedValue({ connector: "google" });
  mocks.google.mockResolvedValue({ status: "connected" });
  mocks.link.mockImplementation(id => "url-" + id);
  mocks.conversation.mockResolvedValue({
    conversation: { channel: "whatsapp" }, contact: { id: "ct", waIdentity: "123@g.us" },
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("Disponibilidade dos convites de agendamento", () => {
  it("oculta convites sem permissão de operar a Agenda e mantém as propostas", async () => {
    profile("read");
    expect(await load()).toEqual([{ id: "p", kind: "proposal", url: "url-p" }]);
    expect((await clickSales()).status).toBe(403);
    expect((await clickGroup()).status).toBe(403);
    expect(mocks.settings).not.toHaveBeenCalled();
    expect(mocks.sql).toHaveBeenCalledTimes(1);
  });

  it("não gera links de agenda desativada em vendas, grupos e campanhas", async () => {
    vi.stubEnv("AGENDA", "off");
    expect(await load()).toEqual([{ id: "p", kind: "proposal", url: "url-p" }]);
    mocks.sql.mockResolvedValueOnce([{ contact_id: "ct" }]).mockResolvedValueOnce([{ id: "chat" }]);
    expect((await clickSales()).status).toBe(409);
    expect((await clickGroup()).status).toBe(404);
    await expect(validateContent("org", spec.sender, booking)).rejects.toThrow(/Agenda/);
    expect(mocks.link).toHaveBeenCalledExactlyOnceWith("p");
    expect(mocks.google).not.toHaveBeenCalled();
  });

  it("só oferece convites compatíveis com o conector atual e nunca retorna regras do agente", async () => {
    expect(await load()).toEqual(["g", "p", "a"].map(id => ({ id, kind: id === "p" ? "proposal" : "booking", url: "url-" + id })));
    mocks.settings.mockResolvedValue({ connector: "enlace-fijo" });
    mocks.active.mockResolvedValue(true);
    expect(await load()).toEqual([{ id: "p", kind: "proposal", url: "url-p" }, { id: "n", kind: "booking", url: "url-n" }]);
    expect(mocks.active).toHaveBeenCalledWith("org");
    mocks.active.mockResolvedValue(false);
    expect(await load()).toEqual([{ id: "p", kind: "proposal", url: "url-p" }]);
  });

  it("verifica a conexão novamente na validação usada pelo envio de campanha", async () => {
    await expect(validateContent("org", spec.sender, booking)).resolves.toBeUndefined();
    mocks.google.mockResolvedValue({ status: "error" });
    await expect(validateContent("org", spec.sender, booking)).rejects.toThrow(/Agenda/);
    await expect(validateContent("org", spec.sender, spec.first)).resolves.toBeUndefined();
    expect((await clickGroup()).status).toBe(409);
    expect(mocks.link).not.toHaveBeenCalled();
  });

  it("mantém a criação manual para grupos e negociações com o Google conectado", async () => {
    mocks.sql.mockResolvedValueOnce([{ contact_id: "ct" }]).mockResolvedValueOnce([{ id: "chat" }]);
    expect((await clickSales()).status).toBe(200);
    expect((await clickGroup()).status).toBe(200);
    expect(mocks.link).toHaveBeenCalledTimes(2);
  });

  it("respeita a permissão da Agenda também nas variações e na retomada da campanha", async () => {
    profile("read");
    const id = crypto.randomUUID();
    mocks.sql.mockResolvedValueOnce([{}]);
    expect((await campaigns(request("campaigns", { op: "preview", spec }))).status).toBe(403);
    mocks.sql.mockResolvedValueOnce([{}]).mockResolvedValueOnce([{ spec }]);
    expect((await campaigns(request("campaigns", { op: "resume", id }))).status).toBe(403);
    profile("operate");
    vi.stubEnv("AGENDA", "off");
    mocks.sql.mockResolvedValueOnce([{}]).mockResolvedValueOnce([{ spec }]);
    expect((await campaigns(request("campaigns", { op: "resume", id }))).status).toBe(409);
    expect(mocks.sql).toHaveBeenCalledTimes(5);
  });
});
