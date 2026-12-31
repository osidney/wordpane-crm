import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/conversations/[id]/business-records/route";
import { hasConversationRecords } from "@/server/verticals/conversation";
import type { SessionContext } from "@/lib/auth/session";

const { query, canReadConversation, canReadContact, getConversation } = vi.hoisted(() => ({
  query: vi.fn(), canReadConversation: vi.fn(), canReadContact: vi.fn(), getConversation: vi.fn(),
}));
let actor: SessionContext;
vi.mock("@/lib/api", () => ({
  withAuth: (handler: (session: SessionContext, req: Request, context: unknown) => Promise<Response>) =>
    (req: Request, context: unknown) => handler(actor, req, context),
  apiError: (status: number) => Response.json({}, { status }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => query }));
vi.mock("@/server/access/scope", () => ({ canReadConversation, canReadContact }));
vi.mock("@/server/inbox/queries", () => ({ getConversation }));
vi.mock("@/server/agenda/settings", () => ({ getSettings: () => ({ timezone: "America/Sao_Paulo" }) }));
vi.mock("@/server/agro/service", () => ({ properties: vi.fn() }));
vi.mock("@/server/legal/service", () => ({ staffScope: vi.fn() }));
vi.mock("@/server/agency/service", () => ({ agencyProjectStates: {} }));
vi.mock("@/server/aesthetics/service", () => ({ appointmentStatuses: {} }));
vi.mock("@/server/gym/service", () => ({ membershipStates: {} }));
vi.mock("@/server/vertical-scheduling/service", () => ({ appointmentLabels: {} }));

const chat = { contactId: "c1", isTest: false };
const contact = { organizationId: "org", id: "c1", archivedAt: null };
const request = () => GET(new Request("https://crm.test/api/conversations/chat/business-records?contactId=c2"),
  { params: Promise.resolve({ id: "chat" }) });
const billing = vi.fn();

describe("Cobranças do Inter nos registros da conversa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    actor = {
      role: "member", userId: "user", organizationId: "org",
      access: { memberId: "m", confidential: true, policy: {
        scope: "all", actions: [], triage: true, modules: { inbox: "read", contacts: "read", finance: "read" },
      } },
    };
    canReadConversation.mockResolvedValue(true);
    canReadContact.mockResolvedValue(true);
    getConversation.mockResolvedValue({ conversation: chat, contact });
    billing.mockResolvedValue([{
      id: "id+1", reference: "WP123", state: "open", due: "2027-01-12",
      payer_name: "Restrito", amount_cents: 500, link: "https://crm.test/fatura",
    }]);
    query.mockImplementation((parts: TemplateStringsArray, ...args: unknown[]) =>
      parts.join("?").includes("from inter_charge") ? billing(parts.join("?"), ...args) : [{ module: "inter" }]);
  });

  it("abre o painel mesmo sem verticais e mostra só a referência, situação, vencimento e destino interno", async () => {
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
    try {
      expect(await hasConversationRecords(actor)).toBe(true);
      const response = await request();
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(canReadConversation).toHaveBeenCalledWith(actor, "chat");
      expect(canReadContact).toHaveBeenCalledWith(actor, "c1");
      expect(billing).toHaveBeenCalledWith(expect.stringContaining("c.contact_id=b.contact_id"),
        "org", "c1", "chat", false, "production");
      expect((await response.json()).groups).toEqual([{ module: "inter", records: [{
        id: "id+1", title: "Cobrança WP123", detail: "", status: "Em aberto", tone: "neutral",
        date: { label: "Vencimento", value: "2027-01-12", dayOnly: true },
        href: "/banco-inter?cobranca=id%2B1",
      }] }]);
    } finally { vi.unstubAllEnvs(); }
  });

  it("omite cobranças se o módulo estiver desativado", async () => {
    query.mockImplementation(() => []);
    expect(await hasConversationRecords(actor)).toBe(false);
    expect((await (await request()).json()).groups).toEqual([]);
    expect(query.mock.calls.some(([parts]) => parts.join("?").includes("from inter_charge"))).toBe(false);
  });

  it.each(["finance", "contacts"] as const)("não consulta o Inter sem permissão de %s", async module => {
    actor.access!.policy!.modules[module] = "none";
    expect(await hasConversationRecords(actor)).toBe(false);
    expect((await (await request()).json()).groups).toEqual([]);
    expect(billing).not.toHaveBeenCalled();
  });

  it("omite a cobrança se o contato for restrito mesmo com acesso à conversa", async () => {
    canReadContact.mockResolvedValue(false);
    expect((await (await request()).json()).groups).toEqual([]);
    expect(billing).not.toHaveBeenCalled();
  });

  it("recusa conversas privadas, testes, contatos de outra empresa e trocas de titular", async () => {
    canReadConversation.mockResolvedValueOnce(false);
    expect((await request()).status).toBe(404);
    for (const row of [
      { conversation: { ...chat, isTest: true }, contact },
      { conversation: chat, contact: { ...contact, organizationId: "other" } },
      { conversation: chat, contact: { ...contact, id: "c2" } },
      { conversation: chat, contact: { ...contact, archivedAt: new Date() } },
    ]) {
      getConversation.mockResolvedValueOnce(row);
      expect((await request()).status).toBe(404);
    }
    expect(billing).not.toHaveBeenCalled();
  });
});
