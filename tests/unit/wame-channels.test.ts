import { afterEach, describe, expect, it, vi } from "vitest";
import { agentConnectionKey, wameConnectionKey } from "@/lib/channel-connections";
import { WAME_CHANNELS, wameIdentity, type WameSummary } from "@/lib/wame";
import { uazKey, uazRecipient } from "@/lib/uaz-account";
import { defaultSlaSettings, slaSettingsSchema, slaTarget } from "@/lib/sla";
import { capabilitiesFor, textFits } from "@/server/channels/capabilities";
import { enabledChannelsForOrg, parseChannels } from "@/server/channels/enabled";
import { listWameAccounts, wameAccounts, wameDirectory } from "@/server/channels/wame";
import { parseIdentity } from "@/server/inbox/identity";
import { serializeConversation } from "@/server/inbox/queries";
import { replyWindow } from "@/server/inbox/window";
import { ZERNIO_CHANNELS } from "@/server/zernio/conexiones";

const instances = vi.hoisted(() => vi.fn());
const permissions = vi.hoisted(() => vi.fn());
vi.mock("@/server/channels/connection-policy", () => ({ allowedConnections: permissions }));
vi.mock("@/server/wame/settings", () => ({ listWameInstances: instances }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ CHANNELS: "whatsapp,telegram" }) }));
vi.mock("@/server/instagram/automation-store", () => ({ instagramAutomationsEnabled: async () => false }));
vi.mock("@/server/zernio/module", () => ({ zernioModuleActive: async () => false }));

const base: WameSummary = {
  id: "a95a7bc2-0252-4f81-8073-5163af1f3496",
  name: "Atendimento",
  last4: "xxxx",
  connected: true,
  blocked: false,
  webhook: "enabled",
  enabledChannels: [...WAME_CHANNELS],
  lastInbound: { telegram: "2026-12-15T13:00:00.000Z" },
  checkedAt: "2026-12-15T13:00:00.000Z",
};
afterEach(() => {
  vi.unstubAllEnvs();
  instances.mockReset();
  permissions.mockReset();
});

describe("WAME por organização e conexão", () => {
  it("sem variável de ambiente, aguarda a seleção de canais da instância", async () => {
    vi.stubEnv("WAME_ENABLED", undefined);
    instances.mockResolvedValueOnce([]);
    expect(await listWameAccounts("demo")).toEqual([]);
    instances.mockResolvedValueOnce([{ ...base, enabledChannels: [] }]);
    expect([...await enabledChannelsForOrg("demo", { includeWame: true })]).toEqual(["whatsapp"]);
    instances.mockResolvedValueOnce([{ ...base, enabledChannels: ["telegram"] }]);
    expect([...await enabledChannelsForOrg("demo", { includeWame: true })]).toEqual(["whatsapp", "telegram"]);
  });

  it("sem módulo não acessa a tabela e não habilita Telegram por CHANNELS ou Zernio", async () => {
    vi.stubEnv("WAME_ENABLED", "false");
    expect([...parseChannels("telegram,whatsapp")]).toEqual(["whatsapp"]);
    expect(ZERNIO_CHANNELS).toEqual(["instagram", "messenger", "tiktok"]);
    expect([...await enabledChannelsForOrg("demo", { includeWame: true })]).toEqual(["whatsapp"]);
    expect(await listWameAccounts("demo")).toEqual([]);
    expect(instances).not.toHaveBeenCalled();
  });

  it("separa habilitação, bloqueio e primeira entrada de cada canal", async () => {
    vi.stubEnv("WAME_ENABLED", "true");
    instances.mockImplementation(async (org: string) => org === "demo" ? [base] : [{ ...base, blocked: true }]);
    expect([...await enabledChannelsForOrg("demo", { includeWame: true })]).toEqual(WAME_CHANNELS);
    expect([...await enabledChannelsForOrg("demo")]).toEqual(["whatsapp"]);
    expect([...await enabledChannelsForOrg("outra", { includeWame: true })]).toEqual(["whatsapp"]);
    const rows = await listWameAccounts("demo");
    expect(rows.filter(a => a.connected).map(a => a.channel)).toEqual(["telegram"]);
    expect(rows[0]).not.toHaveProperty("last4");
    expect(wameAccounts([{...base, blocked: true}]).some(a => a.connected)).toBe(false);
    const name = await wameDirectory("demo");
    expect(name(wameIdentity(base.id, "telegram", "12"))).toBe("WAME · Atendimento");
    expect(name(wameIdentity("removida", "telegram", "12"))).toBe("WAME");
    expect(name("5511999999999")).toBeUndefined();
  });

  it("limita os filtros de canais às conexões autorizadas para o atendente", async () => {
    vi.stubEnv("WAME_ENABLED", "true");
    instances.mockResolvedValue([base]);
    const viewer = { userId: "atendente", organizationId: "loja", role: "member" };
    const telegram = wameConnectionKey("telegram", base.id);
    permissions.mockImplementation((_s, accounts: ReturnType<typeof wameAccounts>, key) =>
      accounts.filter(a => key(a) === telegram));
    expect([...await enabledChannelsForOrg("loja", { includeWame: true, viewer })]).toEqual(["whatsapp", "telegram"]);
    expect([...await enabledChannelsForOrg("outra", { includeWame: true, viewer })]).toEqual(["whatsapp"]);
    expect(permissions).toHaveBeenCalledTimes(1);
  });

  it("respeita a janela comum da WAME quando a Meta permitiria uma extensão humana", () => {
    const chat = serializeConversation(
      { channel: "instagram", lastInboundAt: new Date(Date.now() - 26 * 3600_000) } as Parameters<typeof serializeConversation>[0],
      { waIdentity: wameIdentity(base.id, "instagram", "42") } as Parameters<typeof serializeConversation>[1],
      null, null, null, { desde: "2026-11-01", hasta: "2026-11-08" },
    );
    expect(chat).toMatchObject({ windowOpen: false, humanWindow: null, espera: null });
  });

  it("isola o mesmo peer por canal e instância, inclusive na atribuição de IA", () => {
    const keys = WAME_CHANNELS.flatMap(channel => [base.id, "outra"].map(id => {
      const identity = wameIdentity(id, channel, "5511999999999");
      expect(agentConnectionKey(channel, identity)).toBe(wameConnectionKey(channel, id));
      expect(agentConnectionKey("tiktok", identity)).toBeNull();
      expect(parseIdentity(identity)).toBeNull();
      expect(uazKey(identity)).toBe("wame-" + id);
      expect(uazRecipient("5511999999999", identity)).toBeNull();
      return agentConnectionKey(channel, identity);
    }));
    expect(new Set(keys).size).toBe(8);
    expect(agentConnectionKey("whatsapp", "uazacct:loja:123")).toBe("wa:loja");
    expect(agentConnectionKey("whatsapp", "123")).toBe("wa:principal");
    expect(agentConnectionKey("instagram", "ig:123")).toBe("instagram");
  });

  it.each(WAME_CHANNELS)("não oferece outro provedor no compositor de %s", channel => {
    const chat = serializeConversation(
      { channel, lastInboundAt: new Date(Date.now() - 60_000) } as Parameters<typeof serializeConversation>[0],
      { waIdentity: wameIdentity(base.id, channel, "42") } as Parameters<typeof serializeConversation>[1],
      null, null, null, null, true, "WAME · Atendimento",
    );
    expect(chat).toMatchObject({
      channel, windowOpen: true, humanWindow: null, feedbackAvailable: false, accountName: "WAME · Atendimento",
      composer: { wame: true, media: false, structured: false, quoteReply: false },
    });
    expect(chat.composer.uazapi).toBeUndefined();
  });

  it("Telegram aceita texto após o primeiro contato, respeita o limite e metas de SLA", () => {
    expect(capabilitiesFor("telegram")).toMatchObject({ label: "Telegram", textFormat: "plain", windowMs: null });
    expect(textFits("telegram", "á".repeat(4096))).toBe(true);
    expect(textFits("telegram", "á".repeat(4097))).toBe(false);
    expect(replyWindow("telegram", null).standardOpen).toBe(false);
    expect(replyWindow("telegram", new Date(0)).standardOpen).toBe(true);
    const config = slaSettingsSchema.parse({ ...defaultSlaSettings, channels: { telegram: 8 } });
    expect(slaTarget(config, "telegram", [])).toBe(8);
  });
});
