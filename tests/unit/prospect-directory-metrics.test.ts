import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  DirectoryMetrics,
  type MetricRow,
} from "@/components/prospecting/directory-metrics";

function render(rows?: MetricRow[], removed = false) {
  return renderToStaticMarkup(
    createElement(DirectoryMetrics, {
      rows,
      removed,
      focus: "qualified",
      select: vi.fn(),
      suggestion: removed ? undefined : "Bar & Café",
      review: !removed,
      onSuggest: vi.fn(),
    }),
  );
}

describe("Métricas de empresas", () => {
  it("inclui registros antigos no total mas só desenha os últimos sete dias", () => {
    const html = render([
      { age: 7, saved: 47, qualified: 12, due: 1 },
      { age: 0, saved: 2, qualified: 0, due: 2 },
      { age: 6, saved: 4, qualified: 1, due: 0 },
    ]);
    expect(html).toContain("<strong>53</strong>");
    expect(html).toContain("<strong>13</strong>");
    expect(html).toContain("<strong>3</strong>");
    expect(html).toContain("4 / 0 / 0 / 0 / 0 / 0 / 2");
    expect(html).toContain("Bar &amp; Café");
    expect(html).toContain("Revisar abordagem");
  });
  it("distingue carregamento de zero e não inventa histórico", () => {
    expect(render()).toContain("<strong>—</strong>");
    const html = render([], true);
    expect(html).toContain("Retiradas");
    expect(html).toContain("<strong>0</strong>");
    expect(html).not.toContain("<linearGradient");
    expect(html).not.toContain("Revisar abordagem");
  });
});
