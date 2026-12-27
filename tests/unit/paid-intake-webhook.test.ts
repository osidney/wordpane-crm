import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/webhooks/paid-leads/[id]/route";
const db = vi.hoisted(() => ({
  sql: vi.fn(),
  find: vi.fn(),
  receive: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  getSql: () => db.sql,
  schema: { formHook: { organizationId: "org", id: "id" } },
  getDb: () => ({ select: () => ({ from: () => ({ where: db.find }) }) }),
}));
vi.mock("@/lib/crypto", () => ({
  decryptSecret: () =>
    JSON.stringify({
      key: "abcdefgh01234567",
      token: "token",
      appSecret: "app",
    }),
}));
vi.mock("@/server/forms/receive", () => ({ receive: db.receive }));
vi.mock("@/lib/db/tenant", () => ({ scoped: () => true }));
const params = Promise.resolve({ id: "ecb8c114-205e-4ea4-b10d-2d9ff79c66b7" });
const config = {
  provider: "site",
  page: "",
  form: "123",
  org: "org",
  hook: "hook",
};
const body = {
  lead_id: "223",
  form_id: "123",
  name: "Ana",
  phone: "5551911111111",
  campaign_id: "456",
};
const url = "https://local.invalid/";
const request = (data: unknown, authorization = "Bearer abcdefgh01234567") =>
  new Request(url, {
    method: "POST",
    body: JSON.stringify(data),
    headers: { authorization },
  });
beforeEach(() => {
  vi.stubEnv("PAID_INTAKE_DISABLED", "0");
  db.sql.mockReset().mockResolvedValue([config]);
  db.receive.mockReset().mockResolvedValue(Response.json({ received: true }));
  db.find
    .mockReset()
    .mockResolvedValue([
      { id: "hook", organizationId: "org", ownerId: "member", mapping: {} },
    ]);
});
afterEach(() => {
  vi.unstubAllEnvs();
});
it("responde ao desafio da Meta somente com a chave cadastrada", async () => {
  db.sql.mockResolvedValue([{ ...config, provider: "meta" }]);
  const challenge = (key: string) =>
    GET(
      new Request(
        url + "?hub.mode=subscribe&hub.challenge=789&hub.verify_token=" + key,
      ),
      { params },
    );
  expect(await (await challenge("abcdefgh01234567")).text()).toBe("789");
  expect((await challenge("outra")).status).toBe(403);
});
it("ignora a entrega quando a entrada não existe ou está desligada", async () => {
  db.sql.mockResolvedValue([]);
  expect((await POST(request(body), { params })).status).toBe(404);
  vi.stubEnv("PAID_INTAKE_DISABLED", "1");
  expect((await POST(request(body), { params })).status).toBe(404);
  expect(db.sql).toHaveBeenCalledTimes(1);
  expect(db.receive).not.toHaveBeenCalled();
});
it("recusa credenciais, formulário e tamanho incorretos sem criar leads", async () => {
  expect((await POST(request(body, "Bearer invalid"), { params })).status).toBe(
    403,
  );
  expect(db.find).not.toHaveBeenCalled();
  expect(
    (await POST(request({ ...body, form_id: "outra" }), { params })).status,
  ).toBe(403);
  expect(
    (await POST(request({ more: "a".repeat(270000) }), { params })).status,
  ).toBe(413);
  expect(db.receive).not.toHaveBeenCalled();
});
it("responde HTTP 200 ao teste nativo do Google sem persistir o lead", async () => {
  db.sql.mockResolvedValue([{ ...config, provider: "google" }]);
  const r = await POST(
    request({
      ...body,
      user_column_data: [
        { column_id: "EMAIL", string_value: "ana@example.com" },
      ],
      google_key: "abcdefgh01234567",
      is_test: true,
    }),
    { params },
  );
  expect(r.status).toBe(200);
  expect(db.receive).not.toHaveBeenCalled();
});
it("delegação passa pela revisão e deduplicação do mesmo webhook sem expor dados ao remetente", async () => {
  db.receive.mockResolvedValue(
    Response.json({ pending: true, received: true }, { status: 202 }),
  );
  const r = await POST(request({ ...body, organization_id: "outra" }), {
    params,
  });
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ ok: true });
  expect(db.receive).toHaveBeenCalledWith(
    expect.any(Request),
    expect.objectContaining({ organizationId: "org", id: "hook" }),
    expect.objectContaining({ utm_campaign: "456", provider_lead_id: "223" }),
  );
});
