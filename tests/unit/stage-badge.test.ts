import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StageBadge } from "@/components/pipeline/stage-badge";

function render(color: string | null) {
  return renderToStaticMarkup(createElement(StageBadge, {
    name: "Novo lead", color, fallbackDot: "var(--text-3)",
  }));
}

describe("Etiqueta de etapa", () => {
  it("usa a cor do funil mesmo para etapas de mesmo nome", () => {
    for (const color of ["#dc2626", "#2563eb"]) {
      const html = render(color);
      expect(html).toContain("Novo lead");
      expect(html).toContain("background-color:" + color);
      expect(html).toContain("color-mix(in srgb, " + color);
      expect(html).not.toContain("var(--text-3)");
    }
  });

  it("restaura a aparência padrão sem cor ou com valor inválido", () => {
    for (const color of [null, "invalid"]) {
      const html = render(color);
      expect(html).toContain("background-color:var(--text-3)");
      expect(html).not.toContain("color-mix");
    }
  });
});
