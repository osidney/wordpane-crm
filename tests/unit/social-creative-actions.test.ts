import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { creativeAction } from "@/server/marketing/social-creative-actions";
const f = vi.hoisted(() => ({ owner: vi.fn(), sql: vi.fn(), social: vi.fn() }));
vi.mock("@/server/marketing/access", () => ({ marketingOwner: f.owner }));
vi.mock("@/server/marketing/social-actions", () => ({
  socialAction: f.social,
}));
vi.mock("@/server/whatsapp/media", () => ({}));
vi.mock("@/server/zernio", () => ({ ZERNIO_BASE: "https://example.com" }));
vi.mock("@/lib/db", () => ({ getSql: () => f.sql }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 2).toString("base64") }),
}));
vi.mock("@/server/branding", () => ({
  getBranding: async () => ({
    name: "Loja",
    accent: "#006633",
    description: "",
  }),
}));
vi.mock("@/lib/ai/provider", () => ({
  resolveAiProvider: async () => ({ ok: false }),
}));
beforeEach(() => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  f.owner.mockResolvedValue({ organizationId: "tenant", userId: "user" });
  f.sql.mockResolvedValue([]);
  f.social.mockResolvedValue({
    accounts: [{ id: "perfil", platform: "instagram" }],
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const input = {
  action: "batch" as const,
  key: "local",
  accounts: ["perfil"],
  brief: "Duas publicações",
  dates: [1, 2].map((i) => new Date(Date.now() + i * 86400000).toISOString()),
};
it("restringe a criação ao proprietário da empresa", async () => {
  f.owner.mockResolvedValueOnce(null);
  expect((await creativeAction(input)).error).toBeTruthy();
  expect(f.sql).not.toHaveBeenCalled();
});
it("salva um único lote de rascunhos e preserva horários e perfis sem enviar", async () => {
  const result = await creativeAction(input);
  expect(result.message).toContain("2 rascunhos");
  expect(f.social).toHaveBeenCalledExactlyOnceWith({
    action: "load",
    key: "local",
  });
  const [sql, rows] = f.sql.mock.calls.at(-1)!;
  expect(sql.join("")).toContain("insert into marketing_social_post");
  const docs = JSON.parse(rows);
  expect(docs.length).toEqual(2);
  docs.forEach((d: unknown, i: number) =>
    expect(d).toMatchObject({
      organization_id: "tenant",
      key_id: "local",
      owner_id: "user",
      simulation: true,
      document: { schedule: input.dates[i], accounts: ["perfil"] },
    }),
  );
});
it("rejeita contas ausentes e datas invertidas antes da geração", async () => {
  expect(
    (await creativeAction({ ...input, accounts: ["outro"] })).error,
  ).toBeTruthy();
  expect(
    (await creativeAction({ ...input, dates: [...input.dates].reverse() }))
      .error,
  ).toBeTruthy();
  expect(f.sql).not.toHaveBeenCalled();
});
it("salva apenas a chave cifrada e não a devolve em configurações", async () => {
  const r = await creativeAction({ action: "load", offset: 0 });
  const token = "senha-de-teste-sem-valor";
  const saved = await creativeAction({
    action: "settings",
    config: { ...r.config!, source: "openai" },
    token,
    forget: false,
  });
  expect(saved.message).toBeTruthy();
  expect(JSON.stringify(saved)).not.toContain(token);
  expect(JSON.stringify(f.sql.mock.calls)).not.toContain(token);
  expect(JSON.stringify(f.sql.mock.calls)).toContain("cipher");
});

it("recusa uma referência de outra empresa ou vídeo sem alterar a marca", async () => {
  const id = "33fbdae5-18bd-4e81-9b64-323a19beb093";
  expect((await creativeAction({ action: "reference", id })).error).toContain(
    "biblioteca desta empresa",
  );
  expect(f.sql).toHaveBeenCalledTimes(1);
  const [query, org, key] = f.sql.mock.calls[0]!;
  expect(query.join("")).toContain("kind='image'");
  expect([org, key]).toEqual(["tenant", id]);
});
it("rejeita modelos alheios à conexão e opções de arte inválidas", async () => {
  const request = {
    action: "art" as const,
    title: "Outono",
    brief: "Loja",
    ai: true,
  };
  expect(
    (
      await creativeAction({
        ...request,
        options: { model: "modelo-nao-permitido" },
      })
    ).error,
  ).toContain("compatível");
  expect(
    (
      await creativeAction({
        ...request,
        options: { referenceId: "https://example.org/" },
      })
    ).error,
  ).toContain("Revise");
});
