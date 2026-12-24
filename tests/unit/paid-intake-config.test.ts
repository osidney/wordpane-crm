import { it, expect, vi, beforeEach } from "vitest";
import { paidIntakeAction } from "@/server/marketing/paid-intake-actions";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  owner: vi.fn(),
  encrypt: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  getSql: () => Object.assign(mocks.query, { json: (value: unknown) => value }),
}));
vi.mock("@/lib/crypto", () => ({ encryptSecret: mocks.encrypt }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL: "https://example.test" }),
}));
vi.mock("@/server/marketing/access", () => ({ marketingOwner: mocks.owner }));
const hook = "d6582bbf-e4d8-46f3-ac5c-17c5d7b20748";
const add = {
  op: "add",
  hook,
  provider: "google",
  page: "",
  form: "",
  credentials: { key: "secret-012345678901234" },
};
beforeEach(() => {
  mocks.query.mockReset().mockResolvedValue([]);
  mocks.owner.mockReset().mockResolvedValue({ organizationId: "org" });
  mocks.encrypt
    .mockReset()
    .mockReturnValue({ cipher: "encrypted", tag: "tag", iv: "iv" });
});
it("somente o proprietário autorizado configura entradas", async () => {
  mocks.owner.mockResolvedValueOnce(null);
  expect(await paidIntakeAction(add)).toHaveProperty("error");
  expect(mocks.query).not.toHaveBeenCalled();
});
it("nega webhook de outra organização antes de salvar", async () => {
  expect(await paidIntakeAction(add)).toHaveProperty("error");
  expect(mocks.query).toHaveBeenCalledWith(expect.anything(), "org", hook);
  expect(mocks.encrypt).not.toHaveBeenCalled();
});
it("salva a credencial cifrada sem devolvê-la à interface", async () => {
  mocks.query
    .mockResolvedValueOnce([{ mapping: {} }])
    .mockResolvedValueOnce([{ id: hook }]);
  const r = await paidIntakeAction(add);
  expect(r.url).toBe("https://example.test/api/webhooks/paid-leads/");
  expect(mocks.encrypt).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(mocks.query.mock.calls)).not.toContain(
    add.credentials.key,
  );
  expect(JSON.stringify(r)).not.toContain(add.credentials.key);
});
it("rejeita chave vazia, credenciais incompletas e segredo da Meta usado como chave pública", async () => {
  mocks.query.mockResolvedValue([{ mapping: {} }]);
  for (const data of [
    { ...add, credentials: { key: "" } },
    { ...add, provider: "meta" },
    {
      ...add,
      provider: "meta",
      page: "123",
      credentials: {
        ...add.credentials,
        appSecret: add.credentials.key,
        token: "token",
      },
    },
  ]) {
    expect(await paidIntakeAction(data)).toHaveProperty("error");
  }
  expect(mocks.encrypt).not.toHaveBeenCalled();
});
it("testa o mapeamento sem criar conexão nem gravar um contato", async () => {
  mocks.query.mockResolvedValueOnce([{ mapping: {} }]);
  const r = await paidIntakeAction({ op: "test", hook, provider: "meta" });
  expect(r.notice).toContain("Exemplo validado");
  expect(mocks.encrypt).not.toHaveBeenCalled();
  expect(JSON.stringify(mocks.query.mock.calls)).not.toMatch(
    /insert |update |delete /i,
  );
});
it("restringe a desativação à própria organização", async () => {
  await paidIntakeAction({ op: "remove", id: hook });
  expect(mocks.query).toHaveBeenCalledWith(expect.anything(), hook, "org");
});
