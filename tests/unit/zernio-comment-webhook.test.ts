import { expect, it, vi, afterEach } from "vitest";
import { createHash } from "node:crypto";
import {
  socialComment,
  ingestSocialComment,
  extraCommentConnection,
} from "@/server/zernio/comment-webhook";
const mock = vi.hoisted(() => ({
  sql: vi.fn(),
  ingest: vi.fn(),
  enabled: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => mock.sql }));
vi.mock("@/lib/crypto", () => ({ decryptSecret: () => "token" }));
vi.mock("@/server/zernio/module", () => ({ extraInboxEnabled: mock.enabled }));
vi.mock("@/server/marketing/comment-sync", () => ({
  ingestComment: mock.ingest,
}));
const payload = {
  event: "comment.received",
  account: { platform: "instagram", id: "account", username: "loja" },
  comment: {
    platform: "instagram",
    id: "external",
    postId: "internal",
    platformPostId: "media",
    parentCommentId: "parent",
    author: { id: "user", username: "ana" },
    text: "Olá",
    createdAt: "2026-12-21T12:00:00Z",
  },
};
afterEach(() => vi.resetAllMocks());
it("ingere o comentário da conta usando o ID da plataforma e a chave vinculada", async () => {
  mock.enabled.mockResolvedValue(true);
  mock.sql.mockResolvedValue([{}]);
  await ingestSocialComment(payload, "org", "token");
  expect(mock.ingest).toHaveBeenCalledExactlyOnceWith(
    "org",
    createHash("sha256").update("org\0token").digest("hex"),
    expect.objectContaining({ id: "account" }),
    "media",
    expect.objectContaining({ id: "external", author: "ana", text: "Olá" }),
    undefined,
    "parent",
  );
});
it("ignora testes, mensagens, comentários próprios, caminhos inválidos e conflitos de conta", () => {
  for (const p of [
    { test: true },
    { truncated: true },
    { event: "message.received" },
    { account: { ...payload.account, accountId: "other" } },
    { comment: { ...payload.comment, platform: "youtube" } },
    { comment: { ...payload.comment, id: "a/b" } },
    {
      comment: { ...payload.comment, author: { id: "x", isOwnAccount: true } },
    },
    { comment: { ...payload.comment, author: { id: "x", username: "@LOJA" } } },
  ])
    expect(socialComment({ ...payload, ...p })).toBeUndefined();
});
it("não grava comentários sem acesso ao módulo", async () => {
  mock.enabled.mockResolvedValue(false);
  await ingestSocialComment(payload, "org", "token");
  expect(mock.ingest).not.toHaveBeenCalled();
});
it("só reconhece a conta extra com vínculo único e ativo", async () => {
  const event = {
    ...payload,
    account: { ...payload.account, platform: "youtube" },
    comment: { ...payload.comment, platform: "youtube" },
  };
  mock.enabled.mockResolvedValue(true);
  mock.sql
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([
      { organization_id: "org" },
      { organization_id: "org2" },
    ])
    .mockResolvedValueOnce([{ organization_id: "org" }])
    .mockResolvedValueOnce([{}])
    .mockResolvedValueOnce([{ platform: "youtube", account_id: "account" }]);
  expect(await extraCommentConnection(event)).toBeUndefined();
  expect(await extraCommentConnection(event)).toBeUndefined();
  expect(await extraCommentConnection(event)).toEqual({
    organizationId: "org",
    token: "token",
  });
});
