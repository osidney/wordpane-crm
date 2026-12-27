import { it, expect, vi, beforeEach } from "vitest";
import type { ZodType } from "zod";
import { GET, POST } from "@/app/api/settings/ai/center/route";
const { session, sql, call, credential, environment } = vi.hoisted(() => ({
  session: { organizationId: "org", role: "admin" },
  sql: vi.fn(),
  call: vi.fn(),
  credential: vi.fn(async (): Promise<unknown> => null),
  environment: vi.fn((): unknown => null),
}));
vi.mock("@/lib/api", () => ({
  withAuth:
    (f: (s: typeof session, r: Request) => Promise<Response>) => (r: Request) =>
      f(session, r),
  apiError: (status: number) => new Response("", { status }),
  parseBody: async (r: Request, s: ZodType) => ({
    ok: true,
    data: s.parse(await r.json()),
  }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/crypto", () => ({
  decryptSecret: () => "token-ficticio",
  encryptSecret: () => ({ ciphertext: "secreto" }),
}));
vi.mock("@/server/ai/team-store", () => ({
  published: async () => ({ config: { agents: [] } }),
}));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "UTC",
}));
vi.mock("@/server/ai/credentials", () => ({
  getAiCredentialPublic: credential,
}));
vi.mock("@/lib/ai/provider", () => ({ envAiProvider: environment }));
vi.mock("@/lib/ai", () => ({
  callProvider: call,
  ProviderHttpError: class extends Error {},
}));
vi.mock("@/server/ai/meter", () => ({
  measured: (_: unknown, f: (record: () => void) => unknown) => f(() => {}),
  BudgetDenied: class extends Error {},
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
const id = "1dcc87f4-0247-482b-b633-fe28d233f401";
const state = {
  revision: 1,
  settings: {
    budget: 0,
    connections: [
      {
        id,
        name: "A",
        vendor: "anthropic",
        secret: { ciphertext: "secreto" },
        last4: "1234",
        model: "claude",
      },
    ],
    rules: { default: { id, model: "claude", mode: "custom" } },
  },
};
const get = GET as unknown as (r: Request) => Promise<Response>;
const post = POST as unknown as (r: Request) => Promise<Response>;
const url = "http://localhost/api/settings/ai/center";
const send = (q: object) =>
  post(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ revision: 1, ...q }),
    }),
  );
beforeEach(() => {
  vi.resetAllMocks();
  session.role = "admin";
});
it("nega leitura e alterações a membros", async () => {
  session.role = "member";
  expect((await get(new Request(url))).status).toBe(403);
  expect((await send({ action: "delete", id })).status).toBe(403);
  expect(sql).not.toHaveBeenCalled();
});
it("omite o segredo ao carregar as configurações", async () => {
  sql.mockResolvedValueOnce([state]).mockResolvedValueOnce([]);
  const r = await get(new Request(url));
  const text = await r.text();
  expect(text).toContain("1234");
  expect(text).not.toContain("secreto");
});
it("impede exclusão de conexão vinculada e uso de conexão de outra empresa", async () => {
  sql.mockResolvedValue([state]);
  expect((await send({ action: "delete", id })).status).toBe(422);
  expect((await send({ action: "list", id: crypto.randomUUID() })).status).toBe(
    422,
  );
  expect(sql).toHaveBeenCalledTimes(2);
});
it("só grava a chave cifrada após teste do provedor", async () => {
  sql.mockResolvedValueOnce([]).mockResolvedValueOnce([{ revision: 1 }]);
  call.mockResolvedValue('{"ok":true}');
  const r = await send({
    revision: 0,
    action: "save",
    vendor: "google",
    name: "Gemini",
    token: "token-ficticio",
    base: "",
    model: "gemini-flash",
    input: 0,
    output: 0,
  });
  expect(r.status).toBe(200);
  expect(call).toHaveBeenCalledOnce();
  expect(JSON.stringify(sql.mock.calls)).not.toContain("token-ficticio");
  expect(JSON.stringify(sql.mock.calls)).toContain("secreto");
});

it.each([null, "paused_no_credit", "paused_invalid_token", "active"])(
  "exibe apenas credencial anterior ativa da empresa (%s)",
  async (status) => {
    sql.mockResolvedValueOnce([state]).mockResolvedValueOnce([]);
    credential.mockResolvedValueOnce(status ? { status, model: "antigo" } : null);
    environment.mockReturnValue({ model: "ambiente" });
    const response = await get(new Request(url));
    const data = await response.json();
    expect(credential).toHaveBeenCalledWith("org");
    expect(data.legacy).toBe(status === "active" ? "antigo" : "");
    expect(data.environmentModel).toBe(status ? "" : "ambiente");
  },
);
