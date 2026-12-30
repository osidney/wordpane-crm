import { it, expect, vi } from "vitest";
import {
  baseline,
  comparisonLog,
  type StoredComparison,
} from "@/lib/agent-comparison-log";
import { GET, POST, DELETE } from "@/app/api/agent/comparisons/route";

const { query, session } = vi.hoisted(() => ({
  query: vi.fn(),
  session: { organizationId: "org", userId: "user", role: "owner" },
}));
vi.mock("@/lib/api", () => ({
  withAuth:
    (fn: (s: typeof session, r: Request) => Promise<Response>) =>
    (req: Request) =>
      fn(session, req),
  apiError: (code: number) => new Response(null, { status: code }),
  parseBody: async (
    req: Request,
    schema: { parse: (b: unknown) => unknown },
  ) => ({ ok: true, data: schema.parse(await req.json()) }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => query }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }),
}));
const log: StoredComparison = {
  id: "1",
  created: "2026-12-14",
  draft: false,
  revision: 2,
  profiles: [
    { id: "a", name: "Lia", model: "modelo A" },
    { id: "b", name: "Leo", model: "modelo B" },
  ],
  suite: {
    minimum: 70,
    cases: [{ text: "Primeira pergunta", expected: "any" }],
  },
  list: [
    { reason: "Regra", agent: "a", score: 80 },
    { reason: "Regra", agent: "b", score: 90 },
  ],
};
it("preserva critérios e remove certificados, instruções e dados extras antes de gravar", () => {
  const record = comparisonLog.parse({
    ...log,
    profiles: log.profiles.map((p) => ({ ...p, instructions: "privado" })),
    list: log.list.map((r) => ({ ...r, certificate: "oculto" })),
  });
  expect(record.suite).toEqual(log.suite);
  expect(record.profiles).toEqual(log.profiles);
  expect(record.list).toEqual(log.list);
  expect(
    comparisonLog.safeParse({ ...log, list: log.list.slice(1) }).success,
  ).toBe(false);
  expect(
    comparisonLog.safeParse({ ...log, list: [...log.list].reverse() }).success,
  ).toBe(false);
});
it("guarda o diagnóstico de uma comparação sem gravar o rascunho descartado nem nomes do catálogo", () => {
  const summary = {
    catalog: "loaded", items: 7, offers: 0, products: 0,
    outcome: "blocked", reason: "price", resolution: "catalog_price",
  };
  const record = comparisonLog.parse({
    ...log,
    list: log.list.map(r => ({...r, commercial: { ...summary, matched: ["Privado"], draft: "Rejeitado" }})),
  });
  expect(record.list[0]?.commercial).toEqual({ ...summary, matched: [] });
});
it("compara pelo perfil e critérios em vez da posição e ignora metas distintas", () => {
  const prior: StoredComparison = {
    ...log,
    id: "0",
    revision: 1,
    profiles: [log.profiles[1], log.profiles[0]],
    list: [...log.list].reverse(),
  };
  expect(baseline([prior], log, 0)?.prior.score).toBe(80);
  expect(baseline([prior], log, 1)?.model).toBe("modelo B");
  expect(
    baseline([{ ...prior, suite: { ...prior.suite, minimum: 71 } }], log, 1),
  ).toBeUndefined();
  expect(
    baseline([log], { ...log, id: "draft", draft: true }, 0)?.revision,
  ).toBe(2);
});
it("limita o histórico ao proprietário, cifra e reabre casos e exclui somente na organização", async () => {
  const url = "http://localhost/api/agent/comparisons";
  const id = crypto.randomUUID();
  const req = (data: object) =>
    new Request(url, { method: "POST", body: JSON.stringify(data) });
  session.role = "member";
  for (const handler of [GET, POST, DELETE])
    expect((await handler(req(log))).status).toBe(403);
  expect(query).not.toHaveBeenCalled();
  session.role = "owner";
  query.mockResolvedValueOnce([{ id }]);
  expect((await POST(req(log))).status).toBe(200);
  const args = query.mock.calls[0]!;
  expect(args[1]).toBe("org");
  expect(args[5]).not.toContain("Primeira pergunta");
  query.mockResolvedValueOnce([
    { id, created_at: log.created, content: JSON.parse(args[5]) },
  ]);
  const result = await (await GET(new Request(url))).json();
  expect(result.items[0]).toEqual({ ...log, id });
  expect(query.mock.calls[1]?.[1]).toBe("org");
  query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id }]);
  expect((await DELETE(req({ id }))).status).toBe(404);
  expect((await DELETE(req({ id }))).status).toBe(200);
  expect(query.mock.calls[3]?.slice(1)).toEqual(["org", id]);
});
