import { beforeEach, expect, it, vi } from "vitest";
import { summarize } from "@/lib/revenue-learning";
import { GET, POST } from "@/app/api/intelligence/learning/route";
const { query, read, session } = vi.hoisted(() => ({
  query: vi.fn(),
  read: vi.fn(),
  session: { role: "owner", organizationId: "org-a", userId: "owner-a" },
}));
vi.mock("@/lib/api", () => ({
  withAuth: (fn: (session: unknown, r: Request) => unknown) => (r: Request) =>
    fn(session, r),
  apiError: (status: number) => new Response("", { status }),
  parseBody: async (
    r: Request,
    schema: { parse: (v: unknown) => unknown },
  ) => ({ ok: true, data: schema.parse(await r.json()) }),
}));
vi.mock("@/server/intelligence/revenue-learning", () => ({
  revenueLearning: read,
}));
vi.mock("@/lib/db", () => ({ getSql: () => query }));
vi.mock("@/lib/crypto", () => ({ encryptSecret: () => ({ encrypted: true }) }));
const url = "http://localhost/api/intelligence/learning";
const input = {
  dimension: "agent",
  key: "a",
  agent: "a",
  revision: 1,
  end: "2026-12-20",
  leads: 5,
  payers: 5,
};
function send(overrides: Record<string, unknown> = {}) {
  return POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ ...input, ...overrides }),
    }),
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  session.role = "owner";
  const agents = [{ id: "a", name: "Ana" }];
  read.mockResolvedValue({
    ...summarize(
      Array(5).fill({
        channel: "whatsapp",
        agent: "a",
        paid: 10,
        won: true,
        prior: false,
        hour: 12,
        strategy: "offer",
      }),
      agents,
    ),
    agents,
    revision: 1,
    marketing: { start: "2026-11-21", end: input.end },
  });
});
it("bloqueia consulta e registro fora da propriedade", async () => {
  session.role = "admin";
  expect((await GET(new Request(url))).status).toBe(403);
  expect((await send()).status).toBe(403);
  expect(read).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
});
it("recalcula a amostra e recusa revisão, agente ou contagem divergentes", async () => {
  for (const changes of [
    { agent: "other" },
    { revision: 2 },
    { payers: 4 },
    { end: "2026-12-19" },
  ])
    expect((await send(changes)).status).toBe(409);
  expect(query).not.toHaveBeenCalled();
});
it("vincula a hipótese ao proprietário e à organização da sessão e trata duplicata", async () => {
  query
    .mockResolvedValueOnce([{ turn_id: "revenue:test" }])
    .mockResolvedValueOnce([]);
  expect((await send()).status).toBe(201);
  expect(read).toHaveBeenCalledWith("org-a");
  expect(query.mock.calls[0]).toEqual(
    expect.arrayContaining([
      "org-a",
      "owner-a",
      expect.stringMatching(/^revenue:/),
      JSON.stringify({ encrypted: true }),
    ]),
  );
  expect((await send()).status).toBe(409);
});
