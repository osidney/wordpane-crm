import { expect, it } from "vitest";
import {
  normalizeBranding,
  paletteTokens,
  workspaceCss,
  DEFAULT_BRANDING,
} from "@/lib/branding";
import {
  defaultPalette,
  palettePresets,
  updatePaletteSchema,
} from "@/lib/workspace-palette";
it("mantém a marca existente e remove o antigo roxo dos destaques", () => {
  expect(normalizeBranding(null)).toEqual(DEFAULT_BRANDING);
  const css = workspaceCss(DEFAULT_BRANDING);
  expect(css).toContain("--wp-ai:#008456");
  expect(css).not.toMatch(/#5241a6|#241c4c|--bubble-/);
});
it("rejeita CSS arbitrário e ignora campos inválidos na leitura", () => {
  const palette = { ...defaultPalette, menu: "#000000;</style>" };
  expect(
    updatePaletteSchema.safeParse({ accent: "#1458ba", palette }).success,
  ).toBe(false);
  expect(workspaceCss({ accent: "#123456", palette })).not.toContain(
    "</style>",
  );
  expect(
    updatePaletteSchema.safeParse({
      accent: "#123456",
      palette: defaultPalette,
      name: "outra",
    }).success,
  ).toBe(false);
});
it("mantém os textos legíveis mesmo com a mesma cor em texto e fundo", () => {
  for (const c of [
    "#000000",
    "#ffffff",
    "#757575",
    "#00ff00",
    "#ff0000",
    "#010512",
  ]) {
    const v = paletteTokens({
      accent: "#007d3b",
      palette: {
        menu: c,
        text: c,
        icon: c,
        advisor: c,
        selection: c,
        incoming: c,
        outgoing: c,
      },
    });
    for (const key of [
      "--wp-side-text",
      "--wp-side-icon",
      "--wp-side-selected-text",
      "--bubble-in-text",
      "--bubble-out-text",
    ])
      expect(v[key]).not.toBe(c);
    expect(v["--wp-ai"]).not.toBe("#ffffff");
  }
});
it.each(palettePresets)(
  "normaliza e preserva a paleta %s",
  (_, accent, menu, advisor) => {
    const palette = { menu, advisor };
    expect(normalizeBranding({ accent, palette }).palette).toEqual(palette);
    expect(paletteTokens({ accent, palette })["--wp-side-bg"]).toBe(menu);
  },
);
