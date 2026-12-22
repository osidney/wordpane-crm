import { expect, it, vi } from "vitest";
import { instagramRuleSchema } from "@/lib/instagram-automations";
import { matchingPostRule } from "@/server/instagram/post-scope";
import type { InstagramCredentials } from "@/server/instagram/credentials";
import { getInstagramPublicationPreview } from "@/server/instagram/send";
vi.mock("@/server/instagram/send", () => ({
  getInstagramPublicationPreview: vi.fn(),
  listInstagramMedia: vi.fn(),
}));
const settings = instagramRuleSchema.parse({
  name: "Catálogo",
  postId: null,
  match: "phrase",
  keywords: ["🔥"],
  privateText: "Olá",
  publicText: null,
  funnelId: "f",
  entryStageId: "s",
  fromStageId: null,
  continuation: null,
});
const all = {
  id: "a",
  name: "Geral",
  post_id: null,
  active_since: "2026-01-01T00:00:00Z",
  connection_key: "meta:1",
  settings,
};
const future = {
  ...all,
  id: "b",
  settings: { ...settings, futureOnly: true as const },
};
const account = {
  source: "meta",
  igUserId: "1",
  organizationId: "abc",
} as InstagramCredentials;
it("preserva regras antigas, aceita seleção e rejeita seleção ambígua ou acima de 500", () => {
  for (const change of [
    { postId: "1" },
    { postId: null },
    { futureOnly: true },
    { postId: "1", postIds: ["1", "2"] },
  ])
    expect(
      instagramRuleSchema.safeParse({ ...settings, ...change }).success,
    ).toBe(true);
  for (const change of [
    { postIds: ["1", "2"] },
    { postId: "1", postIds: ["1", "1"] },
    { postId: "1", postIds: ["2", "1"] },
    { postId: "1", futureOnly: true },
    {
      postId: "1",
      postIds: Array.from({ length: 501 }, (_, i) => String(i + 1)),
    },
  ])
    expect(
      instagramRuleSchema.safeParse({ ...settings, ...change }).success,
    ).toBe(false);
});
it("confere a data de publicação para futuras e isola o cache por conta", async () => {
  const read = vi.mocked(getInstagramPublicationPreview);
  const post = {
    id: "9",
    publishedAt: "2026-02-02T00:00:00Z",
    kind: "post" as const,
    thumbnail: null,
    video: null,
    url: null,
    caption: "",
  };
  read
    .mockResolvedValueOnce(post)
    .mockResolvedValueOnce({ ...post, publishedAt: "2025-12-31T00:00:00Z" })
    .mockRejectedValueOnce(Error());
  const rules = [future, all];
  expect(await matchingPostRule(rules, "Outra", account, "9")).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
  expect(await matchingPostRule(rules, "🔥", account, "9")).toEqual(future);
  expect(await matchingPostRule(rules, "🔥", account, "9")).toEqual(future);
  expect(
    await matchingPostRule(
      rules,
      "🔥",
      { ...account, organizationId: "def" },
      "9",
    ),
  ).toEqual(all);
  expect(await matchingPostRule([future], "🔥", account, "10")).toBeUndefined();
  expect(read).toHaveBeenCalledTimes(3);
});
