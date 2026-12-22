import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PersonalSessions } from "@/components/settings/personal-sessions";

const data = vi.hoisted(() => ({
  user: { userId:"u1", organizationId:"org", role:"member" },
  revoke: vi.fn(), sql: vi.fn(), action: vi.fn(), refresh: vi.fn()
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: data.refresh }));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: async () => data.user }));
vi.mock("@/lib/auth/leer-sesion", () => ({ leerSesion: async () => ({ session:{ id:"current" }, user:{ id:"u1" } }) }));
vi.mock("@/lib/auth", () => ({ getAuth: () => ({ api: { revokeSession:data.revoke } }) }));
vi.mock("@/lib/db", () => ({ getSql: () => data.sql }));
vi.mock("@/components/settings/app-controls", () => ({
  RevokeSession: ({id,revoke}: {id:string;revoke:(id:string)=>Promise<boolean>}) => {
    data.action.mockImplementation(revoke);
    return id;
  },
}));

describe("Minhas sessões", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    data.sql.mockResolvedValueOnce(["current","other"].map(id => ({
      id, user_agent:"WordPane CRM / android", updated_at:new Date(), token:"private-token"
    })));
    const html = renderToStaticMarkup(await PersonalSessions({ user:data.user }));
    expect(html).toContain("Sessão atual");
    expect(html).toContain("WordPane CRM · Android");
    expect(html).not.toContain("private-token");
    data.sql.mockClear();
  });

  it("bloqueia o encerramento da sessão em uso", async () => {
    expect(await data.action("current")).toBe(false);
    expect(data.sql).not.toHaveBeenCalled();
    expect(data.revoke).not.toHaveBeenCalled();
  });

  it("consulta a sessão pelo usuário e organização antes de revogar", async () => {
    data.sql.mockResolvedValueOnce([]);
    await data.action("foreign");
    expect(data.sql.mock.calls[0]?.slice(1)).toEqual(["foreign", "u1", "org"]);
    expect(data.revoke).not.toHaveBeenCalled();
  });

  it("envia ao Better Auth somente o token resolvido no servidor", async () => {
    data.sql.mockResolvedValueOnce([{token:"private-token"}]);
    data.revoke.mockResolvedValueOnce({status:true});
    expect(await data.action("other")).toBe(true);
    expect(data.revoke).toHaveBeenCalledWith({ headers:expect.any(Headers),body:{token:"private-token"} });
    expect(data.refresh).toHaveBeenCalledWith("/settings/apps");
    expect(data.refresh).toHaveBeenCalledWith("/settings/security");
  });
});
