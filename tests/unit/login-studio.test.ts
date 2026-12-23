import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LoginSurface } from "@/components/settings/login-surface";
import { DEFAULT_BRANDING } from "@/lib/branding";
import {
  loginSchema,
  newLogin,
  newPortalLogin,
  preferences,
  type LoginTheme,
} from "@/lib/settings-center";
const theme = newLogin("#007d3b");
function render(t: LoginTheme, portal = false) {
  const props = {
    theme: t,
    brand: DEFAULT_BRANDING,
    portal,
    children: "Formulário",
  };
  return renderToStaticMarkup(createElement(LoginSurface, props));
}
describe("Identidade de acesso", () => {
  it("preserva os destaques de temas salvos antes da escolha de painel", () => {
    const old = { ...theme, panel: undefined };
    expect(render(loginSchema.parse(old))).toContain("Atendimento multicanal");
    expect(render(theme)).toContain("Dados ilustrativos");
  });
  it("mantém a configuração do portal separada e filtra o padrão pelos módulos ativos", () => {
    const basic = newPortalLogin("#007d3b", false, false, false);
    const full = newPortalLogin("#007d3b", true, true, true);
    expect(render(basic, true)).not.toMatch(
      /Meus cursos|notas fiscais|Serviços e contratos/,
    );
    expect(render(full, true)).toContain("Meus cursos");
    expect(render(full, true)).toContain("Serviços e contratos");
    expect(render(full, true)).not.toContain("Vendas do mês");
    expect(preferences.parse({ section: "portal-login", value: full })).toEqual(
      { section: "portal-login", value: full },
    );
    expect(
      preferences.parse({ section: "portal-login", value: null }).value,
    ).toBeNull();
  });
  it("escapa o conteúdo e restringe links públicos a HTTPS", () => {
    for (const url of [
      "javascript:alert(1)",
      "https://user:pw@test.test",
      "//example.org",
      "http://example.org",
      "data:image/png;base64,AA",
      "https://exa mple.org",
    ]) {
      expect(loginSchema.safeParse({ ...theme, helpUrl: url }).success).toBe(
        false,
      );
    }
    const html = render(
      loginSchema.parse({
        ...theme,
        title: "<b>Equipe</b>",
        helpUrl: "https://example.org",
      }),
    );
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain('rel="noopener noreferrer"');
  });
});
