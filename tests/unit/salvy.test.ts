import { afterEach, describe, it, expect, vi } from "vitest";
import { metaLink, type SalvyPage, type SalvyLine } from "@/lib/salvy";
import {
  createNumber,
  keyMode,
  getNumbers,
  getAreaCodes,
} from "@/server/salvy/provider";

const k = "salvy_test_fake_key_for_unit";
const line = {
  id: "numero",
  name: "Vendas",
  phoneNumber: "+5541963475701",
  productType: "mobile-did",
  status: "available",
};
const item: SalvyLine = {
  id: line.id,
  name: line.name,
  number: line.phoneNumber,
  status: "available",
};
const account: NonNullable<SalvyPage["connection"]> = {
  revision: "revision",
  mode: "prod",
  last4: "0000",
  pending: null,
  meta: null,
};
afterEach(() => vi.unstubAllGlobals().unstubAllEnvs());

describe("Salvy e WhatsApp", () => {
  it("só aceita chaves de empresa e bloqueia produção no simulador", () => {
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
    expect(() => keyMode("salvy_org_prod_key_company")).toThrow();
    expect(() => keyMode("salvy_prod_key_company")).toThrow();
    expect(keyMode(k)).toBe("test");
  });
  it("consulta DDDs disponíveis para linhas virtuais", async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        data: [
          { areaCode: 41, available: true },
          { areaCode: 51, available: false },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetch);
    expect(await getAreaCodes(k)).toEqual([41]);
    expect(fetch).toHaveBeenCalledWith(
      "https://api.salvy.com.br/api/v3/area-codes?productType=mobile-did&available=true",
      expect.objectContaining({ redirect: "error" }),
    );
  });
  it("pagina sem expor dados do titular e interpreta estados novos como bloqueados", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [
            { ...line, employee: { fullName: "Privado" }, status: "unknown" },
          ],
          pagination: { page: 2, totalPages: 3 },
        }),
      ),
    );
    expect(await getNumbers(k, 2)).toEqual({
      page: 2,
      pages: 3,
      lines: [{ ...item, status: "blocked" }],
    });
  });
  it("solicita apenas o DID, sem validar na Meta nem ativar chip", async () => {
    const fetch = vi.fn(async () => Response.json(line));
    vi.stubGlobal("fetch", fetch);
    expect(await createNumber(k, 41, "Vendas")).toEqual(item);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "https://api.salvy.com.br/api/v3/phone-accounts/mobile-did",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ areaCode: 41, name: "Vendas" }),
      }),
    );
  });
  it("não repete um pedido de resultado incerto", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValue(new Error("mensagem privada do provedor"));
    vi.stubGlobal("fetch", fetch);
    await expect(createNumber(k, 41, "Vendas")).rejects.toMatchObject({
      uncertain: true,
      message: expect.not.stringContaining("privada"),
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("não vincula só por estar disponível e exige o mesmo número da Meta", () => {
    expect(metaLink(item, account)).toBe("ready");
    const match = { phone: "+55 (41) 96347-5701", active: true };
    expect(metaLink(item, { ...account, meta: match })).toBe("connected");
    expect(
      metaLink(item, { ...account, meta: { ...match, active: false } }),
    ).toBe("reconnect");
    expect(
      metaLink(item, {
        ...account,
        meta: { ...match, phone: "+5511999999999" },
      }),
    ).toBe("conflict");
    expect(
      metaLink({ ...item, status: "canceled" }, { ...account, meta: match }),
    ).toBe("invalid");
    expect(metaLink(item, { ...account, mode: "test", meta: match })).toBe(
      "simulation",
    );
  });
});
