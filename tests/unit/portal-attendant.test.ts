import { test, expect, vi } from "vitest";
import { suggestPortal } from "@/app/(app)/atendimento-portal/inbox-actions";
import { portalVisible } from "@/server/customer-portal/inbox";
const mock = vi.hoisted(() => ({
  ai: vi.fn(),
  enabled: true,
  resolved: false,
}));
vi.mock("@/lib/ai", () => ({ chatJson: mock.ai }));
vi.mock("@/lib/db", () => ({
  getSql: () => {
    throw Error("A sugestão não pode gravar no banco");
  },
}));
vi.mock("@/server/customer-portal/access", () => ({
  portalEnabled: async () => true,
}));
vi.mock("@/server/customer-portal/staff", () => ({
  portalStaff: async () => ({ role: "owner", organizationId: "o" }),
}));
vi.mock("@/server/customer-portal/requests", () => ({
  portalThread: async () => ({
    request: { title: "Aula", status: mock.resolved ? "resolved" : "open" },
    messages: Array.from({ length: 10 }, (_, i) => ({
      author: "customer",
      body: "pergunta" + i,
      attachmentName: "privado.txt",
    })),
  }),
}));
vi.mock("@/server/ai/team-store", () => ({
  published: async () => ({
    config: {
      enabled: mock.enabled,
      agents: [
        { id: "a", name: "Isa", model: "modelo", enabled: true },
        { id: "b", enabled: false },
      ],
    },
  }),
}));
const id = "18f73c62-50e0-43af-9cb0-27b309cd42a4";
test("respeita restrição de acesso por conexão", async () => {
  const user = {
    role: "member",
    userId: "u",
    organizationId: "o",
    access: {
      memberId: "m",
      connectionLimited: true,
      policy: null,
      confidential: false,
    },
  };
  expect(await portalVisible(user)).toBe(false);
  expect(await portalVisible({ ...user, role: "owner" })).toBe(true);
});
test("agente ativo sugere com oito mensagens, sem anexos, e não envia", async () => {
  mock.ai.mockResolvedValue({ ok: true, data: { reply: "Posso ajudar?" } });
  expect(await suggestPortal(id, "b")).toBeNull();
  mock.enabled = false;
  expect(await suggestPortal(id, "a")).toBeNull();
  mock.enabled = true;
  mock.resolved = true;
  expect(await suggestPortal(id, "a")).toBeNull();
  mock.resolved = false;
  expect(await suggestPortal(id, "a")).toBe("Posso ajudar?");
  expect(mock.ai).toHaveBeenCalledTimes(1);
  const [, prompts, options] = mock.ai.mock.calls[0]!;
  expect(options).toMatchObject({ organizationId: "o", model: "modelo" });
  expect(JSON.parse(prompts[1].content).mensagens).toHaveLength(8);
  expect(prompts[1].content).not.toContain("privado.txt");
});
