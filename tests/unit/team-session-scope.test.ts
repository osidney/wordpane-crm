import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ sql: vi.fn(), origin: true }));
vi.mock("@/lib/db", () => ({ getSql: () => mock.sql }));
vi.mock("@/lib/auth/leer-sesion", () => ({
  leerSesion: async () => ({ user: { id: "person" }, session: { id: "current" } }),
}));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => mock.origin }));
vi.mock("@/lib/api", () => ({
  withAuth: (handler: (...args: unknown[]) => Promise<Response>) => (req: Request, ctx: unknown) =>
    handler({ userId: "person", organizationId: "org", role: req.headers.get("role") }, req, ctx),
  apiError: (status: number) => new Response(null, { status }),
  parseBody: async (req: Request) => ({ ok: true, data: await req.json() }),
}));

import { DELETE, GET } from "@/app/api/settings/team/[memberId]/activity/route";
const context = { params: Promise.resolve({ memberId: "member" }) };
function request(role: string, id?: string) {
  return new Request("http://localhost/", {
    headers: { role },
    method: id ? "DELETE" : "GET",
    body: id ? JSON.stringify({ id }) : undefined,
  });
}
beforeEach(() => {
  mock.sql.mockReset();
  mock.origin = true;
});
it("protege a consulta e o encerramento por função", async () => {
  expect((await GET(request("member"), context)).status).toBe(403);
  expect((await DELETE(request("member", "other"), context)).status).toBe(403);
  expect(mock.sql).not.toHaveBeenCalled();
});
it("preserva a própria sessão e recusa outra origem", async () => {
  expect((await DELETE(request("owner", "current"), context)).status).toBe(403);
  mock.origin = false;
  expect((await DELETE(request("owner", "other"), context)).status).toBe(403);
  expect(mock.sql).not.toHaveBeenCalled();
});
it("não lista sessões se o membro não está na empresa", async () => {
  mock.sql.mockResolvedValue([]);
  expect((await GET(request("owner"), context)).status).toBe(404);
  expect(mock.sql).toHaveBeenCalledExactlyOnceWith(expect.anything(), "org", "member");
});
it("limita o encerramento à sessão, organização e membro indicados", async () => {
  mock.sql.mockResolvedValue([]);
  expect((await DELETE(request("owner", "other"), context)).status).toBe(404);
  expect(mock.sql).toHaveBeenCalledExactlyOnceWith(expect.anything(), "other", "org", "member");
});
