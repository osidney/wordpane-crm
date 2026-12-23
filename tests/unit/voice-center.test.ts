const flag = vi.hoisted(() => ({ callCenterEnabled: true }));
vi.mock("@/lib/call-availability", () => flag);
import { afterEach, it, vi, expect } from "vitest";
import { voiceCenterAction } from "@/server/ai/voice-center";
const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  keys: vi.fn(),
  token: vi.fn(),
  sql: vi.fn(),
  read: vi.fn(),
  decrypt: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: mocks.session }));
vi.mock("@/server/zernio/saved-keys", () => ({
  savedKeys: mocks.keys,
  savedToken: mocks.token,
}));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: () => true }));
vi.mock("@/server/access/scope", () => ({ canReadConversation: mocks.read }));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.sql }));
vi.mock("@/lib/crypto", () => ({ decryptSecret: mocks.decrypt }));
vi.mock("@/server/ai/voice-provider", () => ({ voiceKey: vi.fn() }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("não consulta dados da empresa para usuário sem permissão", async () => {
  mocks.session.mockResolvedValue({ organizationId: "org", role: "admin" });
  expect((await voiceCenterAction({ op: "start" })).error).toContain(
    "proprietário",
  );
  expect((await voiceCenterAction({ op: "history", page: 0 })).error).toContain(
    "proprietário",
  );
  expect(mocks.keys).not.toHaveBeenCalled();
  expect(mocks.sql).not.toHaveBeenCalled();
});
it("simulação não acessa chaves nem canais de telefonia", async () => {
  mocks.session.mockResolvedValue({ organizationId: "org", role: "owner" });
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  expect((await voiceCenterAction({ op: "start" })).local).toBe(true);
  expect(
    (await voiceCenterAction({ op: "lines", key: "a".repeat(64) })).error,
  ).toContain("simulador");
  expect(mocks.keys).not.toHaveBeenCalled();
  expect(mocks.token).not.toHaveBeenCalled();
});
it("verifica o escopo de cada ligação antes de decifrar", async () => {
  mocks.session.mockResolvedValue({ organizationId: "org", role: "owner" });
  mocks.sql.mockResolvedValue([
    { conversation_id: "a", content: "forbidden" },
    { conversation_id: "b", content: "allowed" },
  ]);
  mocks.read.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  mocks.decrypt.mockReturnValue('{"name":"Lia"}');
  expect((await voiceCenterAction({ op: "history", page: 0 })).history).toEqual(
    [{ name: "Lia" }],
  );
  expect(mocks.decrypt).toHaveBeenCalledTimes(1);
  expect(mocks.decrypt).toHaveBeenCalledWith("allowed");
});
it("bloqueia a central pausada antes de consultar provedores", async () => {
  mocks.session.mockResolvedValue({ organizationId: "org", role: "owner" });
  flag.callCenterEnabled = false;
  try {
    expect((await voiceCenterAction({ op: "start" })).error).toContain(
      "desativada",
    );
    expect(mocks.keys).not.toHaveBeenCalled();
    expect(mocks.sql).not.toHaveBeenCalled();
  } finally {
    flag.callCenterEnabled = true;
  }
});
