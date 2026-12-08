import { describe, expect, it, vi } from "vitest";
import { djenFilters, searchDjen } from "@/server/legal/djen";

const base = { process: "", oab: "", uf: "", party: "", court: "", start: "2026-12-01", end: "2026-12-08", page: 1 };
const record = {
  id: 120, numero_processo: "0000123-45.2026.8.24.0000", data_disponibilizacao: "2026-12-04",
  siglaTribunal: "TJSC", tipoComunicacao: "Intimação", nomeOrgao: "Vara de teste",
  texto: "<p>Consulte o <a href=\"https://example.invalid\">despacho</a>.</p>", meio: "D",
  ativo: true, status: "P", data_cancelamento: null, hash: "hash-de-teste-120",
};

describe("consulta de publicações no DJEN", () => {
  it("valida os critérios e normaliza o número CNJ e a UF", () => {
    expect(djenFilters.safeParse(base).success).toBe(false);
    expect(djenFilters.safeParse({ ...base, oab: "12345" }).success).toBe(false);
    expect(djenFilters.safeParse({ ...base, party: "Ana", end: "2027-01-01" }).success).toBe(false);
    expect(djenFilters.parse({ ...base, process: record.numero_processo, oab: "12345", uf: "sc" })).toMatchObject({
      process: "00001234520268240000", oab: "12345", uf: "SC",
    });
  });

  it("consulta a API oficial, limita o meio ao diário e devolve a comunicação em texto", async () => {
    const transport = vi.fn(async (_url: URL | RequestInfo) => Response.json({
      status: "success", count: 5, items: [
        record, { ...record, id: 121, meio: "E" }, { ...record, id: 122, siglaTribunal: "TJRS" },
        { ...record, id: 123, data_disponibilizacao: "2026-11-01" }, { ...record, id: 124, data_cancelamento: "2026-12-07" },
      ],
    }));
    const filters = djenFilters.parse({ ...base, court: "TJSC", oab: "123", uf: "SC", party: "Parte teste", page: 2 });
    const result = await searchDjen(filters, transport);
    const url = transport.mock.calls[0]?.[0] as URL;
    expect(url.origin).toBe("https://comunicaapi.pje.jus.br");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      numeroOab: "123", ufOab: "SC", nomeParte: "Parte teste", pagina: "2", meio: "D",
    });
    expect(result.items.map(item => [item.id, item.active])).toEqual([[120, true], [124, false]]);
    expect(result.items[0]).toMatchObject({
      excerpt: "Consulte o despacho.",
      url: "https://comunicaapi.pje.jus.br/api/v1/comunicacao/hash-de-teste-120/certidao",
    });
  });

  it("mostra indisponibilidade e limite da API sem repassar conteúdo do provedor", async () => {
    const filters = djenFilters.parse({ ...base, party: "Parte teste" });
    await expect(searchDjen(filters, async () => new Response("segredo", { status: 500 })))
      .rejects.toThrow("Não foi possível consultar o DJEN");
    await expect(searchDjen(filters, async () => new Response("segredo", { status: 429 })))
      .rejects.toThrow("atingiu o limite");
  });
});
