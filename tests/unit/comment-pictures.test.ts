import { afterEach, expect, it, vi } from "vitest";
import type { Entry } from "@/lib/marketing-community";
import { hydrateCommentPictures } from "@/server/marketing/comment-pictures";
const m = vi.hoisted(() => ({ sql: vi.fn(), creds: vi.fn(), get: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: () => m.sql }));
vi.mock("@/server/instagram/credentials", () => ({
  getInstagramCredentialsByOrg: m.creds,
}));
vi.mock("@/server/zernio", () => ({ zernioFetch: m.get }));
afterEach(() => vi.resetAllMocks());
const n = { id: "a", label: "Loja", platform: "instagram", profile: "p" };
const row = (id: string, authorId?: string): { post: string; item: Entry } => ({
  post: "post",
  item: { id, authorId, author: "Ana", at: "", text: "oi" },
});
const url = "https://cdn.example.com/photo.jpg";
it("preserva foto do provedor, evita consultas e rejeita URL com senha", async () => {
  const a = row("1"),
    b = row("2");
  a.item.picture = url;
  b.item.picture = "https://a:b@cdn.example.com/x";
  await hydrateCommentPictures("org", { ...n, platform: "youtube" }, [a, b]);
  expect(a.item.picture).toBe(url);
  expect(b.item.picture).toBeUndefined();
  expect(m.sql).not.toHaveBeenCalled();
});
it("confere conta, publicação e autor antes de reutilizar a foto do evento", async () => {
  const rows = [row("x"), row("y"), row("z", "new")];
  m.sql.mockResolvedValue([
    { post_id: "post", external_id: "x", picture: url },
    { post_id: "other", external_id: "y", picture: url },
    { post_id: "post", external_id: "z", picture: url, person_id: "old" },
  ]);
  await hydrateCommentPictures("org", n, rows);
  expect(rows.map((r) => r.item.picture)).toEqual([url, undefined, undefined]);
  expect(m.sql.mock.calls[0]!.slice(1)).toEqual([
    "org",
    "zernio:a",
    ["x", "y", "z"],
    "org",
    "zernio:a",
  ]);
  expect(m.get).not.toHaveBeenCalled();
});
it("busca participantes por ID exato, com cache isolado e limite por conta", async () => {
  m.sql.mockResolvedValue([]);
  m.creds.mockImplementation(async (org: string) => ({
    id: "cred",
    organizationId: org,
    accountRef: "a",
    source: "zernio",
    status: "connected",
    token: "demo",
  }));
  m.get
    .mockResolvedValueOnce({
      data: [
        { accountId: "a", participantId: "4", participantPicture: url },
        { accountId: "b", participantId: "5", participantPicture: url },
      ],
    })
    .mockRejectedValueOnce(Error());
  const rows = [row("1", "4"), row("2", "5"), row("3")];
  await hydrateCommentPictures("org", n, rows);
  expect(rows.map((r) => r.item.picture)).toEqual([url, undefined, undefined]);
  await hydrateCommentPictures("org", n, [row("6", "4")]);
  expect(m.get).toHaveBeenCalledTimes(1);
  const other = row("1", "4");
  await hydrateCommentPictures("other", n, [other]);
  expect(m.get).toHaveBeenCalledTimes(2);
  expect(other.item.picture).toBeUndefined();
});

it("atualiza o comentário quando o Direct libera a foto após uma consulta vazia", async () => {
  const { refreshDirectDirectory } =
    await import("@/server/marketing/comment-pictures");
  m.sql.mockResolvedValue([]);
  m.creds.mockResolvedValue({
    id: "cred",
    organizationId: "fresh",
    accountRef: "a",
    source: "zernio",
    status: "connected",
    token: "mock",
  });
  m.get
    .mockResolvedValueOnce({
      data: [{ accountId: "a", participantId: "42", participantPicture: null }],
    })
    .mockResolvedValueOnce({
      data: [{ accountId: "a", participantId: "42", participantPicture: url }],
    });
  const old = row("before", "42");
  await hydrateCommentPictures("fresh", n, [old]);
  expect(old.item.picture).toBeUndefined();
  refreshDirectDirectory("fresh", "a", "cred");
  const next = row("after", "42"),
    other = row("different", "43");
  await hydrateCommentPictures("fresh", n, [old, next, other]);
  expect([old, next, other].map((r) => r.item.picture)).toEqual([
    url,
    url,
    undefined,
  ]);
  expect(m.get).toHaveBeenCalledTimes(2);
});
