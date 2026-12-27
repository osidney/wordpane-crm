import { expect, it, vi } from "vitest";
import { channelsStatus } from "@/server/channels/status";

const wame = vi.hoisted(() => vi.fn().mockResolvedValue([]));
vi.mock("@/server/channels/wame", () => ({ listWameAccounts: wame }));
vi.mock("@/lib/db", () => ({
  schema: { conversation: {}, contact: {} },
  getDb: () => ({
    select: () => ({
      from: () => ({ innerJoin: () => ({ where: () => ({ groupBy: async () => [] }) }) }),
    }),
  }),
}));
vi.mock("@/lib/db/tenant", () => ({ scoped: vi.fn() }));
vi.mock("@/server/channels/enabled", () => ({
  enabledChannelsForOrg: async () => new Set(["whatsapp"]),
}));
vi.mock("@/server/whatsapp/credentials", () => ({
  getCredentialsByOrg: async () => ({
    displayPhoneNumber: "Oficial",
    status: "connected",
  }),
}));
vi.mock("@/server/zernio/conexiones", () => ({
  zernioConnectionsOfOrg: async () => [],
}));
vi.mock("@/server/uazapi/settings", () => ({
  listUazAccounts: async () => [
    { name: "Comercial", key: "a", connected: true },
    { name: "Suporte", key: "b", connected: false },
  ],
}));

it("exibe WhatsApp oficial e todas as contas Uazapi, inclusive a que precisa de reconexão", async () => {
  const rows = await channelsStatus("demo");
  expect(rows).toHaveLength(3);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        account: "Oficial",
        source: "meta",
        connected: true,
      }),
      expect.objectContaining({
        account: "Comercial",
        source: "uazapi",
        connected: true,
      }),
      expect.objectContaining({
        account: "Suporte",
        source: "uazapi",
        status: "reconnect_required",
      }),
    ]),
  );
});

it("identifica separadamente uma conexão WAME ativa, pendente ou bloqueada", async () => {
  const common = { name: "Vendas", blocked: false, connected: false, lastInboundAt: null };
  wame.mockResolvedValueOnce([
    { ...common, id: "a", channel: "telegram", connected: true, lastInboundAt: "2026-12-15T13:00:00.000Z" },
    { ...common, id: "a", channel: "instagram" },
    { ...common, id: "b", channel: "telegram", name: "Suporte", blocked: true },
  ]);
  const rows = (await channelsStatus("demo")).filter(row => row.source === "wame");
  expect(rows).toHaveLength(3);
  expect(rows).toEqual(expect.arrayContaining([
    expect.objectContaining({ accountKey: "wame-a", channel: "telegram", status: "connected", connected: true }),
    expect.objectContaining({ accountKey: "wame-a", channel: "instagram", status: null, lastInboundAt: null }),
    expect.objectContaining({ accountKey: "wame-b", channel: "telegram", status: "reconnect_required", connected: false }),
  ]));
});
