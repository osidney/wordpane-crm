import { it, expect, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { connectorSchema, type Connector } from "@/lib/agent-connectors";
import { consult, ticket, openTicket } from "@/server/ai/agent-connectors";
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64") }),
}));
const cfg: Connector = {
  kind: "erp",
  address: "https://example.org/dados",
  secret: "token_privado",
  path: "data.items",
  fields: "nome,saldo.disponivel",
  range: "",
};
it.each(["api", "erp", "n8n"] as const)(
  "seleciona apenas os campos autorizados para %s",
  async (kind) => {
    const http = vi.fn(async () =>
      JSON.stringify({
        data: {
          items: [
            {
              nome: "Papel",
              saldo: { disponivel: 0, interno: "oculto" },
              telefone: "privado",
            },
          ],
        },
      }),
    );
    expect(await consult({ ...cfg, kind }, http)).toBe(
      "nome = Papel · saldo.disponivel = 0",
    );
    expect(http).toHaveBeenCalledWith(cfg.address, "Bearer " + cfg.secret);
  },
);
it("recusa URL insegura, resposta vazia, credencial refletida e seleção de objeto", async () => {
  for (const address of [
    "http://site.com",
    "https://127.0.0.1",
    "https://teste:senha@site.com",
    "https://site.com/?k=abcd",
    "https://localhost",
  ])
    expect(connectorSchema.safeParse({ ...cfg, address }).success).toBe(false);
  for (const nome of [cfg.secret, "", {}, "a".repeat(30001)])
    await expect(
      consult(cfg, async () => JSON.stringify({ data: { items: [{ nome }] } })),
    ).rejects.toThrow();
});
it("vincula a prévia à empresa e limita sua duração", () => {
  const t = ticket("org", cfg);
  expect(t).not.toContain(cfg.secret);
  expect(openTicket("org", t)).toEqual(cfg);
  expect(openTicket("outra", t)).toBeNull();
  expect(openTicket("org", t + "!")).toBeNull();
  vi.useFakeTimers();
  try {
    vi.advanceTimersByTime(1810000);
    expect(openTicket("org", t)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
it("importa apenas produtos públicos da loja e usa autenticação no cabeçalho", async () => {
  const text = await consult(
    { ...cfg, kind: "woocommerce", secret: "ck_abc:cs_xyz" },
    async (url, auth) => {
      expect(url).toContain("/wp-json/wc/v3/products?status=publish");
      expect(auth).toMatch(/^Basic /);
      return JSON.stringify([
        {
          name: "A",
          status: "publish",
          catalog_visibility: "visible",
          price: "50",
        },
        { name: "B", status: "draft" },
        { name: "C", status: "publish", catalog_visibility: "hidden" },
      ]);
    },
  );
  expect(text).toBe("name = A · price = 50");
});
it.each(["sheets", "drive"] as const)(
  "usa Google %s somente leitura",
  async (kind) => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const secret = JSON.stringify({
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
      client_email: "teste@crm.iam.gserviceaccount.com",
      token_uri: "https://ignore.invalid",
    });
    const out = await consult(
      { ...cfg, kind, address: "arquivo", range: "A1:B3", secret },
      async (url, auth, body) => {
        if (body) {
          expect(url).toBe("https://oauth2.googleapis.com/token");
          const jwt = new URLSearchParams(body).get("assertion")!;
          expect(
            JSON.parse(Buffer.from(jwt.split(".")[1]!, "base64url").toString())
              .scope,
          ).toMatch(/readonly$/);
          return '{"access_token":"fake_token"}';
        }
        expect(auth).toBe("Bearer fake_token");
        if (url.includes("sheets.googleapis.com"))
          return '{"values":[["Produto","Valor"],["Arroz","10"]]}';
        if (url.includes("fields=mimeType"))
          return '{"mimeType":"application/vnd.google-apps.document"}';
        expect(url).toContain("/export?");
        return "Arroz";
      },
    );
    expect(out).toBe(
      kind === "drive" ? "Arroz" : "Produto = Arroz · Valor = 10",
    );
  },
);
