import { afterEach, describe, expect, it, vi } from "vitest";
import {
  listThreads,
  saveAccount,
  listMessages,
  verifyThread,
} from "@/server/zernio/inbox-extra";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({ BETTER_AUTH_SECRET: "testing-only-zernio-inbox-secret" }),
}));

describe("caixa unificada do Zernio", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("aceita plataformas novas e limita a conversa à conta e à organização autorizadas", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        data: [
          {
            accountId: "a",
            id: "thread/one",
            platform: "nova-rede",
            participantName: "Maria",
            lastMessage: "Olá",
            updatedTime: "2026-12-19T16:42:11Z",
            unreadCount: 2,
          },
          { accountId: "outra", id: "privado" },
        ],
        pagination: { hasMore: true, nextCursor: "segunda" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const page = await listThreads("org", "a", "test");
    expect(page.items).toHaveLength(1);
    expect(page.next).toBe("segunda");
    const thread = page.items[0]!;
    expect(thread.time).toBe("2026-12-19T16:42:11Z");
    expect(thread.unread).toBe(true);
    expect(thread.unreadCount).toBe(2);
    expect(verifyThread("org", "a", thread.id, thread.proof)).toBe(true);
    expect(verifyThread("org2", "a", thread.id, thread.proof)).toBe(false);
    expect(verifyThread("org", "outra", thread.id, thread.proof)).toBe(false);
    expect(verifyThread("org", "a", "privado", thread.proof)).toBe(false);
    expect(String(fetchMock.mock.calls[0]![0])).toContain("accountId=a");
  });
  it("distingue uma conta sem acesso a DMs de uma caixa vazia", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({
            data: [],
            meta: { accountsSkipped: [{ accountId: "post-only" }] },
          }),
        ),
    );
    await expect(listThreads("org", "post-only", "test")).rejects.toMatchObject(
      { status: 422 },
    );
  });
  it("entrega as mensagens da conversa em ordem cronológica", async () => {
    const row = { accountId: "a", conversationId: "t", direction: "incoming" };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          messages: [
            {
              ...row,
              id: "2",
              message: null,
              attachments: [{}],
              createdAt: "2026-12-01T12:00:00Z",
            },
            {
              ...row,
              id: "1",
              message: "Olá",
              createdAt: "2026-12-01T11:00:00Z",
            },
            {
              ...row,
              id: "3",
              accountId: "b",
              createdAt: "2026-12-01T11:00:00Z",
            },
          ],
        }),
      ),
    );
    const page = await listMessages("a", "t", "test");
    expect(page.items.map((x) => x.text)).toEqual([
      "Olá",
      "Mensagem com anexo",
    ]);
  });
});

it("não valida uma autorização do Google Ads como caixa de mensagens", async () => {
  const remote = vi.fn();
  vi.stubGlobal("fetch", remote);
  try {
    const res = await saveAccount("org","teste",{accountId:"agency",name:"Ads",platform:"googleads"});
    expect(res.status).toEqual(422);
    expect((await res.json()).error.code).toBe("ads_account");
    expect(remote).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});
