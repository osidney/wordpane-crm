import { it, expect, vi } from "vitest";
import { POST } from "@/app/api/agent/team-intelligence/route";
const { chat, session } = vi.hoisted(() => ({
  chat: vi.fn(),
  session: { organizationId: "org", role: "owner" },
}));
vi.mock("@/lib/ai", () => ({ chatJson: chat }));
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
const call = () =>
  POST(
    new Request("http://localhost/api/agent/team-intelligence", {
      method: "POST",
      body: JSON.stringify({ brief: "Equipe para agendar aulas de surf." }),
    }),
  );
it("restringe o criador ao proprietário e não consulta a IA em caso de recusa", async () => {
  session.role = "member";
  try {
    expect((await call()).status).toBe(403);
    expect(chat).not.toHaveBeenCalled();
  } finally {
    session.role = "owner";
  }
});
it("usa o provedor da empresa e devolve só a sugestão validada", async () => {
  const data = {
    name: "Escola de surf",
    goal: "Receber alunos",
    specialists: [
      { slug: "clara", keywords: "agenda", reason: "Marcar aulas" },
    ],
    examples: ["Quero ver a agenda"],
  };
  chat.mockResolvedValueOnce({ ok: true, data, raw: "reservado" });
  expect(await (await call()).json()).toEqual(data);
  expect(chat.mock.calls.at(-1)?.[2]).toMatchObject({
    organizationId: "org",
    usageContext: { kind: "team_design" },
  });
  chat.mockResolvedValueOnce({
    ok: false,
    error: "provider_error",
    failure: { kind: "credit" },
    detail: "reservado",
  });
  const response = await call();
  expect(response.status).toBe(422);
  expect(await response.text()).not.toContain("reservado");
});
