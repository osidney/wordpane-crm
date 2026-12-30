import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CatalogSettings } from "@/app/(app)/settings/modules/shop_orders/catalog";
import type { SessionContext } from "@/lib/auth/session";
import type { ShopCatalogSettings } from "@/lib/shop-catalog";
import { shopRepurchases } from "@/server/my-day/shop-repurchase";
import { canManageCatalog, catalogSettingsInput } from "@/server/shop-orders/catalog-settings";
import { validateCatalogSnapshot } from "@/server/shop-orders/catalog-sync";

const connectionId = "31255aba-6fa1-4791-a285-8475fe65dd98";
const settings: ShopCatalogSettings = {
  id: connectionId, name: "Serra Cafés", platform: "WooCommerce", provider: "woocommerce",
  digital: false, enabled: false, aiEnabled: false, hasCredentials: true,
  ordersSyncedAt: null, ordersError: null, syncedAt: null, count: 0,
  syncing: false, fresh: false, error: null,
};
const product = {
  productId: "12", externalId: "12:8", sku: "CAFE-250", title: "Café", variant: "250 g",
  price: 32.90, currency: "BRL", url: "https://loja.example/cafe", imageUrl: null, available: true,
};
const actor: SessionContext = {
  role: "admin", userId: "actor", organizationId: "org",
  access: { policy: null, memberId: "member", confidential: false },
};
const limited: SessionContext = {
  ...actor, access: { ...actor.access!, policy: {
    scope: "all", triage: true, modules: { settings: "operate" }, actions: [],
  } },
};

describe("visibilidade e configuração do catálogo de lojas", () => {
  it("exige administrador com permissões de configuração e operação em toda a caixa", () => {
    expect(canManageCatalog(actor)).toBe(true);
    expect(canManageCatalog({...actor, role: "member"})).toBe(false);
    expect(canManageCatalog({...actor, access: {...actor.access!, connectionLimited: true}})).toBe(false);
    expect(canManageCatalog({...actor, access: {...actor.access!, confidential: true}})).toBe(false);
    expect(canManageCatalog(limited)).toBe(false);
  });

  it("bloqueia credenciais parciais, chave de conta e IA com o catálogo desligado", () => {
    const config = {connectionId, enabled: true};
    expect(catalogSettingsInput.safeParse(config).success).toBe(true);
    for (const changes of [
      {organizationId:"outra"}, {enabled:false, aiEnabled:true},
      {credentials:{clientId:"teste"}}, {credentials:{clientId:"teste",clientSecret:"  "}},
      {enabled:false, credentials:{clientId:"teste",clientSecret:"abc"}}, {connectionId:"outra"},
    ]) expect(catalogSettingsInput.safeParse({...config,...changes}).success).toBe(false);
  });

  it("aceita snapshots completos, inclusive vazios, e não copia metadados privados", () => {
    expect(validateCatalogSnapshot([])).toEqual([]);
    expect(validateCatalogSnapshot([{...product, credentials:"privado"}])).toEqual([product]);
    expect(() => validateCatalogSnapshot([product,product])).toThrow(/repetidos/);
    for (const changes of [
      {productId:""}, {externalId:""}, {currency:"real"}, {price:-1}, {url:"https://loja.example/wp-admin"},
      {url:"https://loja.example/cafe?access_token=privado"}, {imageUrl:"http://loja.example/foo"},
      {url:"javascript:alert()"}, {imageUrl:"https://127.0.0.1/x"}, {available:"false"},
    ]) expect(() => validateCatalogSnapshot([product,{...product, externalId:"12:9", ...changes}])).toThrow(/inválidos/);
  });

  it("mantém credenciais fora do HTML e diferencia conexão de autorização da API", () => {
    const html = renderToStaticMarkup(createElement(CatalogSettings, {
      initial:[settings], agent:true, conversation:"conv",
    }));
    expect(html).toContain("Só pedidos");
    expect(html).not.toContain("API autorizada");
    expect(html).not.toContain("Permitir sugestões");
    expect(html).toContain("conversation=conv");
    expect(html).toContain("loja=" + connectionId);
    const enabled = renderToStaticMarkup(createElement(CatalogSettings, {
      initial:[{...settings, enabled:true, fresh:true, syncedAt:"2026-12-01T09:00:00Z"}], agent:true,
    }));
    expect(enabled).toContain("API autorizada");
    expect(enabled).toContain("Permitir sugestões e links pela IA");
    expect(enabled).not.toContain("clientSecret");
  });

  it("omite recompra sem acesso à caixa de entrada ou sem responsável pessoal", async () => {
    const input = {
      viewer:limited, memberId:"member", team:false, timezone:"America/Sao_Paulo",
      from:"2026-12-01", to:"2026-12-01", now:new Date("2026-12-01T15:00:00Z"),
    };
    expect(await shopRepurchases(input)).toEqual([]);
    expect(await shopRepurchases({...input, viewer:actor, memberId:""})).toEqual([]);
  });
});
