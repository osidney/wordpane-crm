import { it, expect, vi, afterEach } from "vitest";
import { socialMode, interaction, waiting } from "@/lib/inbox-social";
import { brandForAccount } from "@/components/channel-badge";
import {
  readSocialInbox,
  actSocialInbox,
} from "@/server/marketing/inbox-social";
const mocks = vi.hoisted(() => ({
  sql: vi.fn(),
  access: vi.fn(),
  keys: vi.fn(),
  policy: vi.fn(),
}));
vi.mock("@/server/marketing/comment-pictures", () => ({
  hydrateCommentPictures: async () => {},
}));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.sql }));
vi.mock("@/server/marketing/access", () => ({ marketingOwner: mocks.access }));
vi.mock("@/lib/auth/crm-access", () => ({
  canUseModule: () => true,
  needsConversationFilter: mocks.policy,
}));
vi.mock("@/server/zernio/saved-keys", () => ({ savedKeys: mocks.keys }));
vi.mock("@/server/zernio", () => ({ ZERNIO_BASE: "https://mock.invalid" }));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
async function demo() {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  mocks.sql.mockResolvedValue([]);
  mocks.access.mockResolvedValue({ organizationId: "demo" });
  return (await readSocialInbox()).rows;
}
it("mantém a política de visibilidade também no servidor", async () => {
  mocks.access
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ organizationId: "org" });
  mocks.policy.mockReturnValue(true);
  await expect(readSocialInbox()).rejects.toThrow();
  await expect(readSocialInbox()).rejects.toThrow();
  expect(mocks.sql).not.toHaveBeenCalled();
});
it("distingue canal, público e privado e não habilita DM em avaliação", async () => {
  const rows = await demo();
  expect(rows.length).toBe(7);
  for (const row of rows) {
    const s = row.social!,
      p = row.account.platform;
    expect(brandForAccount(p)).toBeDefined();
    expect(interaction(row)).toBe(s.section);
    expect(waiting(row)).toBe(true);
    expect(socialMode(s, p, "private")).toBe(
      ["instagram", "facebook"].includes(p),
    );
    expect(socialMode(s, p, "note")).toBe(true);
    expect(socialMode({ ...s, writable: false }, p, "public")).toBe(false);
    expect(socialMode(s, p, "public")).toBe(!s.item.blocked);
    if (p === "youtube")
      await expect(
        actSocialInbox({
          id: row.id,
          op: "private",
          confirmed: true,
          body: "x",
        }),
      ).rejects.toThrow();
  }
  expect(mocks.keys).not.toHaveBeenCalled();
});
it("não confunde notas com respostas e preserva incerteza após tentativa", async () => {
  const [row] = await demo();
  const s = row!.social!;
  s.history.push({
    mode: "note",
    body: "x",
    id: "01",
    state: "accepted",
    at: "",
  });
  expect(waiting(row!)).toBe(true);
  s.history.push({
    mode: "public",
    body: "x",
    id: "02",
    state: "unknown",
    at: "",
  });
  expect(waiting(row!)).toBe(true);
  expect(socialMode(s, "instagram", "public")).toBe(false);
  s.history[1]!.state = "accepted";
  expect(waiting(row!)).toBe(false);
  expect(socialMode(s, "instagram", "private")).toBe(true);
});
it("não permite registrar duas respostas concorrentes na mesma modalidade", async () => {
  const [row] = await demo();
  let claimed = false;
  mocks.sql.mockImplementation(async (parts: string[]) => {
    if (parts.join("").includes("returning id") && !claimed) {
      claimed = true;
      return [{ id: row!.id }];
    }
    return [];
  });
  const act = () =>
    actSocialInbox({
      id: row!.id,
      op: "public",
      confirmed: true,
      body: "Teste",
    });
  const result = await Promise.allSettled([act(), act()]);
  expect(result.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(mocks.keys).not.toHaveBeenCalled();
});
it("revalida a origem e distingue os dois destinos da API com confirmação", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("MARKETING_COMMUNITY_WRITES", "0");
  vi.stubEnv("INBOX_COMMENT_REPLIES", "1");
  mocks.access.mockResolvedValue({ organizationId: "fake-account" });
  mocks.keys.mockResolvedValue([{ id: "source", token: "mock" }]);
  mocks.sql.mockImplementation(async (parts: string[]) =>
    parts.join("").includes("returning id")
      ? [{ id: 1 }]
      : parts.join("").includes("from inbox_comment c where")
        ? [
            {
              post: "post",
              item: { id: "comment", author: "Teste", text: "Olá", at: "" },
            },
          ]
        : [],
  );
  const writes: string[] = [];
  const request = vi.fn(async (input: string, options: RequestInit) => {
    const u = new URL(input);
    if (u.host !== "mock.invalid") throw Error();
    if (options.method === "POST") {
      writes.push(u.pathname);
      return Response.json({ success: true });
    }
    if (u.pathname === "/accounts")
      return Response.json({
        accounts: [{ _id: "account", platform: "instagram" }],
      });
    if (u.pathname === "/inbox/comments")
      return Response.json({
        data: [
          {
            id: "post",
            accountId: "account",
            content: "Demo",
            commentCount: 1,
          },
        ],
      });
    if (u.pathname === "/inbox/mentions") return Response.json({ data: [] });
    if (u.pathname === "/inbox/comments/post")
      return Response.json({
        comments: [{ id: "comment", message: "Olá", from: { name: "Teste" } }],
      });
    throw Error();
  });
  vi.stubGlobal("fetch", request);
  const { rows } = await readSocialInbox();
  expect(rows).toHaveLength(1);
  const id = rows[0]!.id;
  await expect(
    actSocialInbox({ id, op: "public", body: "teste" }),
  ).rejects.toThrow();
  expect(writes).toHaveLength(0);
  await actSocialInbox({ id, op: "public", confirmed: true, body: "teste" });
  await actSocialInbox({ id, op: "private", confirmed: true, body: "teste" });
  expect(writes).toEqual([
    "/inbox/comments/post",
    "/inbox/comments/post/comment/private-reply",
  ]);
});
it("mostra a resposta do robô no resumo e mantém notas na conversa", async () => {
  const [row] = await demo();
  mocks.sql.mockResolvedValue([
    {
      id: row!.id,
      seen: false,
      archived: false,
      history: [
        {
          id: "a",
          origin: "automation",
          mode: "public",
          state: "accepted",
          body: "Olá!",
          at: "2030-01-01T15:00:00Z",
        },
        {
          id: "b",
          mode: "note",
          state: "accepted",
          body: "Nota de teste",
          at: "2030-01-01T15:01:00Z",
        },
      ],
    },
  ]);
  const [updated] = (await readSocialInbox()).rows;
  expect(updated!.preview).toBe("Robô: Olá!");
  expect(updated!.unread).toBe(false);
  expect(updated!.social!.history).toHaveLength(2);
  expect(waiting(updated!)).toBe(false);
});
it("a permissão da caixa não libera outras mutações de Marketing", async () => {
  const { call, sendInboxComment } =
    await import("@/server/marketing/community-api");
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("MARKETING_COMMUNITY_WRITES", "0");
  vi.stubEnv("INBOX_COMMENT_REPLIES", "1");
  await expect(
    call("mock", "/comment-automations", {}, "POST", {}),
  ).rejects.toThrow();
  vi.stubEnv("INBOX_COMMENT_REPLIES", "0");
  await expect(
    sendInboxComment("mock", "a", "post", "id", "teste", false),
  ).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
