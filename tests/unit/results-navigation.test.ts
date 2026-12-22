import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ResultsClient } from "@/components/results/results-client";
import type { ResultsAccess } from "@/lib/results-navigation";
import type { NavigationGroup } from "@/components/ui/grouped-navigation";

const navigation = vi.hoisted(() => vi.fn((_props: {
  groups: NavigationGroup<string>[];
  value: string;
}) => null));
vi.mock("@/components/ui/grouped-navigation", () => ({ GroupedNavigation: navigation }));

const denied: ResultsAccess = {
  pipeline: false, sales: false, prospecting: false, proposals: false,
  support: false, sla: false, feedback: false, bot: false, legal: false,
  calendar: false, tasks: false, hygiene: false, campaigns: false, instagram:false,
  ads: false, finance: false,
};

function render(access: Partial<ResultsAccess>) {
  navigation.mockClear();
  return renderToStaticMarkup(createElement(ResultsClient, {
    access: { ...denied, ...access }, funnels: [], currency: "BRL",
    agenda: false, today: "2026-12-01", timezone: "America/Sao_Paulo", initialTab: "ads",
  }));
}

describe("Navegação dos resultados", () => {
  it("preserva o destino inicial e exibe cada relatório uma vez", () => {
    render(Object.fromEntries(Object.keys(denied).map(key => [key, true])));
    const { groups, value } = navigation.mock.calls[0]![0];
    expect(value).toBe("ads");
    expect(groups).toHaveLength(5);
    expect(groups.flatMap(group => group.items.map(item => item.value)).sort())
      .toEqual(Object.keys(denied).filter(key => key !== "pipeline").sort());
  });

  it("oculta grupos vazios e mantém o primeiro relatório permitido como alternativa", () => {
    render({ legal: true, campaigns: true });
    const { groups, value } = navigation.mock.calls[0]![0];
    expect(value).toBe("legal");
    expect(groups.map(group => group.items.map(item => item.value))).toEqual([["campaigns"], ["legal"]]);
  });

  it("não apresenta o seletor sem permissões", () => {
    expect(render({})).toContain("Nenhum relatório disponível");
    expect(navigation).not.toHaveBeenCalled();
  });
});
