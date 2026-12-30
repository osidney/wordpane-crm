import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/(app)/notas-fiscais/exportar/route";
import { parseCsv } from "@/lib/contact-import";

const { session, admin, enabled, sql } = vi.hoisted(() => ({
  session: vi.fn(),
  admin: vi.fn(),
  enabled: vi.fn(),
  sql: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: session }));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://crm.example" }) }));
vi.mock("@/server/commerce-access", () => ({ commerceAdmin: admin, fiscalEnabled: enabled }));
vi.mock("@/server/fiscal/service", () => ({
  labels: {
    issued: "Autorizada",
    error: "Rejeitada",
    unknown: "Conferir no emissor",
    replaced: "Substituída",
  },
}));

const accessKey = "1234567890".repeat(5);
const invoice = {
  id: "9975d61f-1d7c-445c-ad29-5c772e21698b",
  created: "10/10/2026",
  competence: "30/09/2026",
  state: "issued",
  number: "1001",
  amount: 78949,
  provider: "nacional",
  access_key: accessKey,
  dps_id: "DPS1234",
  name: 'Loja "Exemplo"; LTDA',
  title: "Consultoria em TI",
  document_cipher: "dado-restrito",
  remote_id: "id-privado",
  config: { key: "chave-privada" },
};

const run = (query: string) =>
  GET(new Request("https://origem-nao-confiavel.example/notas-fiscais/exportar?" + query));

function stream(...batches: object[][]) {
  const release = vi.fn();
  const cursor = vi.fn(() => ({
    [Symbol.asyncIterator]() {
      return {
        next: async () =>
          batches.length ? { value: batches.shift(), done: false } : { done: true },
        return: release,
      };
    },
  }));
  sql.mockReturnValue({ cursor });
  return { cursor, release };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  session.mockResolvedValue({ organizationId: "empresa-a" });
  admin.mockReturnValue(true);
  enabled.mockResolvedValue(true);
  stream();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Notas fiscais · exportação contábil", () => {
  it("mantém apenas o ambiente de homologação no simulador", async () => {
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
    expect((await run("environment=production")).status).toBe(404);
    expect(sql).not.toHaveBeenCalled();
    const csv = await run("environment=sandbox");
    expect(csv.status).toBe(200);
    expect(parseCsv(await csv.text())).toHaveLength(1);
  });

  it("exige sessão, permissão administrativa e módulo habilitado", async () => {
    session.mockResolvedValueOnce(null);
    expect((await run("environment=sandbox")).status).toBe(404);
    expect(admin).not.toHaveBeenCalled();
    admin.mockReturnValueOnce(false);
    expect((await run("environment=production")).status).toBe(404);
    expect(enabled).not.toHaveBeenCalled();
    enabled.mockResolvedValueOnce(false);
    expect((await run("environment=production")).status).toBe(404);
    expect(enabled).toHaveBeenCalledWith("empresa-a");
    expect(sql).not.toHaveBeenCalled();
  });

  it.each([
    "",
    "environment=test",
    "environment=production&environment=sandbox",
    "environment=sandbox&org=outra",
    "environment=production&status=toString",
    "environment=sandbox&q=%00",
    "environment=production&q=" + "a".repeat(101),
  ])("recusa filtros inválidos ou ambíguos (%s)", async (query) => {
    expect((await run(query)).status).toBe(400);
    expect(sql).not.toHaveBeenCalled();
  });

  it("preserva organização, ambiente e filtros de todas as páginas, sem segredos", async () => {
    const { cursor } = stream(
      [invoice],
      [
        {
          ...invoice,
          state: "replaced",
          provider: "asaas",
          competence: null,
          access_key: null,
          dps_id: null,
        },
      ],
    );
    const response = await run("environment=production&q=+Loja+");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("notas-fiscais-producao.csv");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const [strings, ...values] = sql.mock.calls[0]!;
    const query = strings.join("?");
    expect(query).toContain("c.organization_id=f.organization_id");
    expect(query).toContain("f.organization_id=? and f.environment=?");
    expect(query).not.toMatch(/limit|\bf\.\*|cipher|config|\.xml|\.pdf/i);
    expect(values).toEqual(["empresa-a", "production", "", "", "", "Loja", "%Loja%"]);
    expect(cursor).toHaveBeenCalledWith(500);
    const csv = Buffer.from(await response.arrayBuffer()).toString("utf8");
    expect(csv.match(/\uFEFF/g)).toHaveLength(1);
    expect(csv).not.toMatch(/dado-restrito|id-privado|chave-privada|origem-nao-confiavel/);
    const list = parseCsv(csv);
    expect(list).toHaveLength(3);
    expect(list[1]).toEqual([
      "Produção",
      "10/10/2026",
      "30/09/2026",
      "Emissor Nacional",
      "Autorizada",
      "1001",
      accessKey,
      "DPS1234",
      invoice.name,
      invoice.title,
      "789,49",
      "https://crm.example/notas-fiscais?environment=production&nota=" + invoice.id,
    ]);
    expect(list[2]?.slice(2, 8)).toEqual(["", "Asaas", "Substituída", "1001", "", ""]);
  });

  it("neutraliza fórmulas em campos de texto, inclusive caracteres invisíveis e variantes Unicode", async () => {
    stream([
      {
        ...invoice,
        state: "unknown",
        name: "\u200B ＝2+2",
        title: "\r\n+1+1",
        number: "-4",
        dps_id: "\t@valor",
      },
    ]);
    const response = await run("environment=sandbox&status=pendencias");
    expect(response.headers.get("content-disposition")).toContain("homologacao.csv");
    const [strings, ...values] = sql.mock.calls[0]!;
    expect(strings.join("?")).toContain("f.state in ('error','unknown')");
    expect(values).toContain("pendencias");
    expect(values).toContain("sandbox");
    const [, entry] = parseCsv(await response.text());
    expect(entry).toEqual(
      expect.arrayContaining([
        "Homologação",
        "Conferir no emissor",
        "'＝2+2",
        "'+1+1",
        "'-4",
        "'@valor",
      ]),
    );
  });

  it("fecha o cursor quando o download é interrompido", async () => {
    const { release } = stream([invoice]);
    const response = await run("environment=sandbox&status=issued");
    await response.body!.cancel();
    expect(release).toHaveBeenCalledOnce();
  });
});
