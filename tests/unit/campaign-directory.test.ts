import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { campaignDirectory, initialFilters, type DirectoryFilters } from "@/components/campaigns/directory";
import { CampaignDirectory } from "@/components/campaigns/campaign-directory";
import type { CampaignRow, Overview } from "@/components/campaigns/types";
import { emptySegment } from "@/lib/wa-campaign";

function row(id: string, changes: Partial<CampaignRow> = {}): CampaignRow {
  return {
    id, name: id, revision: "1", state: "draft", due: null, todayAttempts: 0, inWindow: true,
    total: 0, sent: 0, replies: 0, delivered: 0, seen: 0, attention: 0,
    spec: {
      name: id, sender: "office", filters: emptySegment,
      first: {kind: "text", body: "Mensagem", actions: false, booking: false},
      follow: null, hours: 24,
    },
    ...changes,
  };
}

const data: Overview = {
  connections: [
    { id: "office", name: "São Paulo", provider: "uazapi" },
    { id: "branch", name: "Filial", provider: "uazapi" },
  ],
  campaigns: [
    row("Ação de verão"),
    row("Reativação", {state: "scheduled", replies: 4, attention: 2, due: "2026-12-26T10:00:00Z"}),
    row("Fim do ano", {
      state: "completed", replies: 7, attention: 1, due: "2026-12-22T10:00:00Z",
      spec: {...row("Fim do ano").spec, sender: "branch"},
    }),
  ],
  models: [], official: [], segments: [], stages: [], owners: [],
};

function list(filters: Partial<DirectoryFilters>, results = false) {
  return campaignDirectory(data, {...initialFilters, ...filters}, results).rows.map(r => r.name);
}

function render(campaigns: CampaignRow[], canEdit: boolean, results = false) {
  const noop = () => {};
  return renderToStaticMarkup(createElement(CampaignDirectory, {
    data: {...data, campaigns}, filters: initialFilters, results, busy: false, canEdit,
    onEdit: noop, onChange: noop, onReport: noop, onAction: noop, showTab: noop,
  }));
}

describe("Campanhas · diretório", () => {
  it("combina situação, remetente e busca sem acentos pelo nome ou conexão", () => {
    expect(list({search: "  VERAO "})).toEqual(["Ação de verão"]);
    expect(list({search: "sao", status: "attention"})).toEqual(["Reativação"]);
    expect(list({sender: "branch", status: "replied"})).toEqual(["Fim do ano"]);
    expect(list({sender: "office", status: "completed"})).toEqual([]);
    expect(list({status: "scheduled"})).toEqual(["Reativação"]);
  });
  it("ordena indicadores sem mudar a lista da API e exclui rascunhos de resultados", () => {
    expect(list({order: "attention"}, true)).toEqual(["Reativação", "Fim do ano"]);
    expect(list({order: "replies"}, true)).toEqual(["Fim do ano", "Reativação"]);
    expect(list({order: "start"})).toEqual(["Fim do ano", "Reativação", "Ação de verão"]);
    expect(list({})).toEqual(["Ação de verão", "Reativação", "Fim do ano"]);
  });
  it("limita a página ao intervalo restante após atualizar os dados", () => {
    const campaigns = Array.from({length: 13}, (_, i) => row(String(i)));
    const result = campaignDirectory({...data, campaigns}, {...initialFilters, page: 9}, false);
    expect(result).toMatchObject({page: 2, pages: 2, count: 13});
    expect(result.rows.map(c => c.id)).toEqual(["12"]);
  });
  it("expõe ações do relatório e mantém destinatários fora da lista", () => {
    const html = render(data.campaigns, true);
    expect(html).toContain("2 envios a conferir");
    expect(html).toContain('aria-label="Ver respostas de Reativação"');
    expect(html).toContain('aria-label="Duplicar Reativação"');
    expect(html).toContain("Editar rascunho");
    expect(render(data.campaigns, true, true)).not.toContain("Ação de verão");
  });
  it("não oferece ações de escrita para quem só consulta campanhas", () => {
    const html = render(data.campaigns, false);
    expect(html).toContain("Ver resultados");
    expect(html).not.toMatch(/Duplicar|Editar rascunho|Pausar|Retomar/);
    expect(render([], false)).not.toContain("Criar campanha");
    expect(render([], true)).toContain("Criar campanha");
  });
});
