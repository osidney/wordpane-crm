import { vi, expect, it } from "vitest";
import { socialAdvice } from "@/server/marketing/social-governance";
const { chat, stats, query } = vi.hoisted(() => ({
  chat: vi.fn(),
  stats: vi.fn(),
  query: vi.fn(),
}));
vi.mock("@/lib/ai", () => ({ chatJson: chat }));
vi.mock("@/server/marketing/access", () => ({
  marketingOwner: async () => ({ organizationId: "org-test" }),
}));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getSql: () => query,
}));
vi.mock("@/server/branding", () => ({
  getBranding: async () => ({ currency: "BRL" }),
}));
vi.mock("@/server/marketing/social-actions", () => ({ socialAction: stats }));
it("só envia à IA após confirmação, sem credenciais nem identificadores de clientes", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  try {
    await socialAdvice("key321", "account", 30, false);
    expect(chat).not.toHaveBeenCalled();
    query.mockResolvedValue([
      {
        id: "secret-id",
        caption: "Como vender",
        sales: 2,
        leads: 6,
        open: 3,
        value: 100,
        shared: true,
      },
    ]);
    stats.mockResolvedValue({
      network: "instagram",
      stats: {
        totals: { views: 55 },
        times: [{ day_of_week: 0, hour: 2, avg_engagement: 50, post_count: 2 }],
      },
    });
    chat.mockResolvedValue({ ok: true, data: { analysis: "Sugestão" } });
    expect(await socialAdvice("key321", "account", 30, true)).toBe("Sugestão");
    expect(stats).toHaveBeenCalledWith({
      action: "stats",
      account: "account",
      key: "key321",
      days: 30,
    });
    const prompt = chat.mock.calls[0]![1][1].content;
    expect(prompt).not.toMatch(/secret-id|key321/);
    expect(JSON.parse(prompt)).toMatchObject({
      rede: "instagram",
      slots: [{ day: 6, hour: 23 }],
      rows: [{ sales: 2, shared: true }],
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
