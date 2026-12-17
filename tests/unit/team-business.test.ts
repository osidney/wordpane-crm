import { it, expect, vi, beforeEach } from "vitest";
import { businessContext } from "@/server/ai/team-business";
import type { Decision } from "@/lib/agent-team";
const { auth, read, publish, query } = vi.hoisted(() => ({
  auth: vi.fn(),
  read: vi.fn(),
  publish: vi.fn(),
  query: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => query }));
vi.mock("@/server/access/scope", () => ({ canReadConversation: auth }));
vi.mock("@/server/ai/team-actions", () => ({ publisher: publish }));
vi.mock("@/server/verticals/conversation", () => ({
  conversationBusinessRecords: read,
}));
const actor = { organizationId: "a", userId: "u" };
const decision = {
  mode: "auto",
  agent: { policy: { businessModules: ["food", "clinic"] } },
} as Decision;
beforeEach(() => {
  vi.clearAllMocks();
  publish.mockResolvedValue(actor);
  auth.mockResolvedValue(true);
  query.mockResolvedValue([{ contact_id: "contact-a" }]);
  read.mockResolvedValue([
    {
      module: "food",
      records: [{ title: "Pedido #4", status: "Entregue", detail: "interno" }],
    },
  ]);
});
it("consulta somente os módulos liberados para o contato da conversa visível", async () => {
  const summary = await businessContext("a", 3, "chat", decision);
  expect(publish).toHaveBeenCalledWith("a", 3);
  expect(auth).toHaveBeenCalledWith(actor, "chat");
  expect(read).toHaveBeenCalledWith(actor, "contact-a", ["food"]);
  expect(summary?.[0]?.registros[0]).toEqual({
    referencia: "Pedido #4",
    situacao: "Entregue",
  });
});
it("não consulta quando a conversa é restrita ou foi arquivada", async () => {
  auth.mockResolvedValueOnce(false);
  await businessContext("a", 3, "outro", decision);
  expect(query).not.toHaveBeenCalled();
  query.mockResolvedValueOnce([]);
  await businessContext("a", 3, "arquivada", decision);
  expect(read).not.toHaveBeenCalled();
});
it("não abre registros em simulação de observação ou sem módulos", async () => {
  await businessContext("a", 3, "chat", { ...decision, mode: "observe" });
  await businessContext("a", 3, "chat", { ...decision, agent: undefined });
  expect(publish).not.toHaveBeenCalled();
});
