import { expect, it, vi } from "vitest";
import { channelsStatus } from "@/server/channels/status";

vi.mock("@/lib/db", () => ({
  schema: { conversation: {} },
  getDb: () => ({
    select: () => ({
      from: () => ({ where: () => ({ groupBy: async () => [] }) }),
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
