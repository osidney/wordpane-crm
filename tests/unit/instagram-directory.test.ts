import { beforeEach, describe, expect, it, vi } from "vitest";
import { instagramHandle, instagramSearchKey } from "@/lib/instagram-directory";
import { POST } from "@/app/api/inbox/instagram-directory/route";

const api = vi.hoisted(() => ({
  allowed: vi.fn(), send: vi.fn(), sql: vi.fn(), comments: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  withAuth: (fn: (session: object, req: Request) => Promise<Response>) =>
    (req: Request) => fn({ organizationId: "org", userId: "user" }, req),
  parseBody: async (req: Request, schema: { parse: (v: unknown) => unknown }) =>
    ({ ok: true, data: schema.parse(await req.json()) }),
  apiError: (status: number) => new Response(null, { status }),
}));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: () => true }));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
vi.mock("@/server/channels/enabled", () => ({ enabledChannelsForOrg: () => new Set(["instagram"]) }));
vi.mock("@/server/channels/connection-access", () => ({ connectionAllowed: api.allowed }));
vi.mock("@/server/instagram/credentials", () => ({ getInstagramCredentialsByOrg: () => ({ status: "connected" }) }));
vi.mock("@/server/instagram/automation-store", () => ({ showInstagramAutomations: api.comments, instagramConnectionKey: () => "meta:1" }));
vi.mock("@/server/instagram/send", () => ({ replyToInstagramComment: api.send, IG_TEXT_MAX_BYTES: 1000 }));
vi.mock("@/server/contact-photo", () => ({ instagramProfile: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: () => api.sql }));
function send() {
  return (POST as unknown as (request: Request) => Promise<Response>)(new Request("https://example.test/api/inbox/instagram-directory", {
    method: "POST", body: JSON.stringify({ action: "private", id: "6ad01c2c-43f4-4ab9-bbde-44e537893302", text: "Olá!" }),
  }));
}
describe("Diretório do Instagram", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.allowed.mockResolvedValue(true);
    api.comments.mockResolvedValue(true);
  });
  it("normaliza nomes e arrobas", () => {
    expect(instagramHandle(" @ana.lima_01 ")).toBe("ana.lima_01");
    expect(instagramSearchKey("@Júlia")).toBe("julia");
  });
  it.each([".", "..", "ana..nome", "https://example.com", "a?b", "a/b", "a b", "@@ana"])("não abre %s", input => {
    expect(instagramHandle(input)).toBe("");
  });
  it("exige acesso à conexão", async () => {
    api.allowed.mockResolvedValue(false);
    expect((await send()).status).toBe(403);
    expect(api.sql).not.toHaveBeenCalled();
  });
  it("respeita a permissão de comentários", async () => {
    api.comments.mockResolvedValue(false);
    expect((await send()).status).toBe(403);
    expect(api.send).not.toHaveBeenCalled();
  });
  it("só envia depois de reservar o comentário", async () => {
    api.sql.mockReturnValueOnce({}).mockReturnValueOnce({}).mockResolvedValueOnce([]);
    expect((await send()).status).toBe(409);
    expect(api.send).not.toHaveBeenCalled();
  });
  it("usa o identificador da publicação e do comentário obtidos no servidor", async () => {
    api.sql.mockReturnValueOnce({}).mockReturnValueOnce({}).mockResolvedValueOnce([{ post_id:"post",external_id:"comment" }]);
    expect((await send()).status).toBe(200);
    expect(api.send).toHaveBeenCalledWith(expect.objectContaining({ private:true,postId:"post",commentId:"comment",text:"Olá!" }));
  });
});
