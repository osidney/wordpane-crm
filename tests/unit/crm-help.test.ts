import { describe, expect, it, vi } from "vitest";
import { availableTopics, matchTopic, topics } from "@/lib/crm-help";
import { POST } from "@/app/api/agent/crm-help/route";
import { getSessionOrNull } from "@/lib/auth/session";
import { chatJson } from "@/lib/ai";

vi.mock("@/lib/ai", () => ({ chatJson: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: vi.fn(), requireSession: () => getSessionOrNull() }));
vi.mock("@/server/access/authorize", () => ({ authorizeCrmRequest: vi.fn() }));

function ask(paths: string[]) {
  return POST(new Request("https://crm.test/api/agent/crm-help", {
    method: "POST", headers: { "content-type": "application/json", origin: "https://crm.test" },
    body: JSON.stringify({ paths, question: "Como organizar minha rotina?" }),
  }));
}

describe("Central de ajuda do CRM", () => {
  it("restringe destinos às telas conhecidas e habilitadas", () => {
    const allowed = availableTopics([{href:"/inbox"}, {href:"https://example.com"}, {href:"/settings/team/permissions"}]);
    expect(allowed.map(t => t.href)).toEqual(["/inbox"]);
    expect(matchTopic("Como conectar meu WhatsApp?", allowed)).toBeUndefined();
    expect(new Set(topics.map(t => t.href)).size).toBe(topics.length);
    expect(topics.every(t => /^\/[a-z/-]+$/.test(t.href) && t.steps.length >= 2)).toBe(true);
  });
  it.each([
    ["Preciso importar contatos", "/contacts"],
    ["Como conectar o WhatsApp?", "/settings/channels"],
    ["Quero configurar um agente de IA", "/agent"],
    ["Como crio uma campanha?", "/campanhas"],
    ["Como consultar o financeiro?", "/recorrencias"],
    ["Como usar o funil?", "/pipeline"],
    ["Como criar uma nota interna?", "/inbox"],
  ])("localiza o guia local para %s", (q, path) => {
    expect(matchTopic(q, topics)?.href).toBe(path);
  });
  it("recusa uso de IA por perfil sem permissão", async () => {
    vi.mocked(getSessionOrNull).mockResolvedValue({ organizationId:"test", userId:"test", role:"member", access: { memberId:"one", confidential:true, policy:null } });
    expect((await ask(["/agent"])).status).toBe(403);
    expect(chatJson).not.toHaveBeenCalled();
  });
  it("limita a recomendação ao índice de um guia autorizado", async () => {
    vi.mocked(getSessionOrNull).mockResolvedValue({ organizationId:"test", userId:"one", role:"owner" });
    vi.mocked(chatJson).mockResolvedValue({ ok:true, raw:"", data:{ index:0, href:"https://bad.example" } });
    expect(await (await ask(["https://bad.example", "/meu-dia"])).json()).toEqual({ href:"/meu-dia" });
  });
  it("preserva o fallback local quando o provedor falha", async () => {
    vi.mocked(getSessionOrNull).mockResolvedValue({ organizationId:"test", userId:"one", role:"owner" });
    vi.mocked(chatJson).mockRejectedValue(new Error("privado"));
    const response = await ask(["/meu-dia"]);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("privado");
  });
});
