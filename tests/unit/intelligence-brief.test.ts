import { it, expect, vi } from "vitest";
import { intent, startDate, trend, money } from "@/lib/intelligence/brief";
import { GET } from "@/app/api/intelligence/brief/route";
import { POST } from "@/app/api/intelligence/ask/route";
const { role, run, query, transcribe } = vi.hoisted(() => ({
  role: { role: "member", organizationId: "A", userId: "X" },
  run: vi.fn(),
  query: vi.fn(),
  transcribe: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  withAuth: (fn: (s: unknown, r: Request) => unknown) => (r: Request) =>
    fn(role, r),
  apiError: (n: number) => new Response("", { status: n }),
  parseBody: async (
    req: Request,
    s: { parse: (value: unknown) => unknown },
  ) => ({ ok: true, data: s.parse(await req.json()) }),
}));
vi.mock("@/server/intelligence/brief", () => ({ executive: run }));
vi.mock("@/server/intelligence/ask", () => ({ ask: query }));
vi.mock("@/server/ai/audio-notes", () => ({ taskTranscript: transcribe }));
it("mantém a semana local de segunda a domingo, inclusive na virada do ano", () => {
  expect(startDate("2027-01-03", "week")).toBe("2026-12-28");
  expect(startDate("2027-01-04", "week")).toBe("2027-01-04");
  expect(startDate("2027-01-04", "month")).toBe("2027-01-01");
  expect(startDate("2024-03-01", "rolling")).toBe("2024-02-01");
});
it("não confunde recebimento e venda nem calcula variação sem base", () => {
  expect(intent("Quanto vendemos esta semana?")).toMatchObject({
    range: "week",
    topic: "sales",
  });
  expect(intent("Quanto recebemos este mês?")).toMatchObject({
    range: "month",
    topic: "cash",
  });
  expect(intent("Quem ficou de receber uma proposta ontem?").topic).toBe(
    "proposal",
  );
  expect(intent("Organize minha agenda amanhã")).toMatchObject({
    topic: "agenda",
    tomorrow: true,
  });
  expect(intent("Quais clientes querem cancelar?").topic).toBe("retention");
  expect(intent("Quais são as metas dos agentes?").topic).toBe("goals");
  expect(intent("Desligar tudo").topic).toBeUndefined();
  expect(trend(100, 0)).not.toContain("%");
  expect(trend(90, 100)).toContain("Queda de 10%");
  expect(money(2350)).toContain("23,50");
});
it("protege consulta e voz antes de acessar informações ou chamar IA", async () => {
  const r = new Request("http://localhost/api/intelligence/brief");
  for (const kind of ["member", "admin"]) {
    role.role = kind;
    expect((await GET(r)).status).toBe(403);
    expect((await POST(r)).status).toBe(403);
  }
  expect(run).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
  role.role = "owner";
  expect((await GET(new Request(r.url + "?range=toString"))).status).toBe(422);
  run.mockResolvedValueOnce({ ok: true });
  expect((await GET(r)).headers.get("Cache-Control")).toContain("no-store");
  expect(run).toHaveBeenCalledWith(role, "rolling");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  try {
    const f = new FormData();
    f.set("audio", new Blob(["simulado"]));
    expect(
      (await POST(new Request(r.url, { method: "POST", body: f }))).status,
    ).toBe(422);
    expect(transcribe).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});
it("distingue Meta Ads das metas internas", () => {
  expect(intent("Quanto gastamos em Meta Ads?").topic).toBe("ads");
});
