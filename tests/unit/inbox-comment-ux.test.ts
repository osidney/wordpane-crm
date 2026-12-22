import { it, expect, vi, beforeEach } from "vitest";
import { commentTracker, syncNotice } from "@/components/inbox/social-notice";
import { suggestComment } from "@/server/marketing/comment-suggestion";
import type { InboxEmail } from "@/lib/zernio-inbox";
const f = vi.hoisted(() => ({ owner: vi.fn(), read: vi.fn(), ai: vi.fn() }));
vi.mock("@/lib/ai", () => ({ chatJson: f.ai }));
vi.mock("@/server/marketing/access", () => ({ marketingOwner: f.owner }));
vi.mock("@/server/marketing/inbox-social", () => ({ readSocialInbox: f.read }));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
const id = "a".repeat(64);
function comment(key: string): InboxEmail {
  return {
    id,
    key,
    name: "Demonstração",
    proof: "",
    preview: "olá",
    account: { platform: "instagram", accountId: "abc", name: "Demo" },
    unread: true,
    social: {
      section: "comments",
      source: "demo",
      item: {
        id: "sample",
        text: "Olá, me ligue no 11912345678",
        author: "Nome",
        at: "2026-12-01T11:01:01Z",
      },
      history: [],
      demo: false,
      writable: false,
    },
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  f.owner.mockResolvedValue({ organizationId: "org" });
  f.read.mockResolvedValue({ rows: [comment("a")] });
  f.ai.mockResolvedValue({ ok: true, data: { reply: "Como podemos ajudar?" } });
});
it("não alerta no carregamento, duplicação ou reaparição", () => {
  const count = commentTracker();
  expect(count([comment("a")])).toBe(0);
  expect(
    count([
      comment("a"),
      comment("b"),
      comment("b"),
      { ...comment("c"), archived: true },
      { ...comment("d"), unread: false },
    ]),
  ).toBe(1);
  expect(count([])).toBe(0);
  expect(count([comment("a"), comment("b")])).toBe(0);
});
it("aponta publicações divergentes sem inventar comentários", () => {
  expect(syncNotice(2, true)).toContain("2 publicações");
  expect(syncNotice(1, false)).toContain("1 publicação");
  expect(syncNotice(0, false)).toBe("");
});
it("gera apenas um rascunho mesmo em modo de leitura e remove o telefone do prompt", async () => {
  expect(await suggestComment(id, "public")).toBe("Como podemos ajudar?");
  expect(JSON.stringify(f.ai.mock.calls[0]?.[1])).not.toContain("11912345678");
  expect(f.ai.mock.calls[0]?.[2].organizationId).toBe("org");
  await expect(suggestComment(id, "private")).rejects.toThrow();
  expect(f.ai).toHaveBeenCalledTimes(1);
});
it("não solicita IA para comentário inacessível, arquivado ou sem permissão", async () => {
  f.owner.mockResolvedValueOnce(null);
  await expect(suggestComment(id, "public")).rejects.toThrow();
  expect(f.read).not.toHaveBeenCalled();
  await expect(suggestComment("b".repeat(64), "public")).rejects.toThrow();
  f.read.mockResolvedValueOnce({ rows: [{ ...comment("a"), archived: true }] });
  await expect(suggestComment(id, "public")).rejects.toThrow();
  expect(f.ai).not.toHaveBeenCalled();
});
