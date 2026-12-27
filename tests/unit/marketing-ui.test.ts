import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  Campaign,
  MarketingReport,
  Metrics,
  Provider,
} from "@/lib/marketing";
import { Marketing } from "@/components/marketing";
import { Detail } from "@/components/marketing/reports";
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/server/marketing/actions", () => ({
  accountAction: vi.fn(),
  askMarketing: vi.fn(),
  createMarketingTask: vi.fn(),
}));
const m: Metrics = {
  spend: 125,
  leads: 10,
  qualified: 5,
  sales: 2,
  revenue: 625,
  paid: 0,
  clicks: 30,
  impressions: 300,
  conversations: 9,
  proposals: 3,
};
const campaign: Campaign = {
  ...m,
  id: "1",
  accountId: "2",
  name: "A <campanha>",
  status: "ACTIVE",
  provider: "meta",
  ads: [
    {
      ...m,
      id: "3",
      name: "Anúncio Y",
      status: "ACTIVE",
      creativeUrl: "https://example.org/ad",
      previewUrl: null,
    },
  ],
};
const data: MarketingReport = {
  totals: m,
  previous: { ...m, spend: 10 },
  currency: "BRL",
  start: "2026-11-01",
  end: "2026-11-30",
  daily: [{ ...m, date: "2026-11-03" }],
  campaigns: [campaign],
  leads: [],
  alerts: ["Erro na sincronização"],
  recommendations: ["Analise a oferta"],
  unattributed: 3,
  unattributedSales: 1,
};
const ownerProps = {
  days: 30,
  owner: true,
  data,
  accounts: [
    {
      id: "2",
      provider: "meta" as const,
      name: "Conta X",
      currency: "BRL",
      timezone: "America/Sao_Paulo",
      syncedAt: null,
      error: null,
    },
  ],
  reports: "Relatórios",
};
const view = (section?: string, provider?: Provider) =>
  renderToStaticMarkup(
    createElement(Marketing, { ...ownerProps, section, provider }),
  );
describe("Marketing • navegação e escopo", () => {
  it("conserva a navegação compacta, os relatórios e o indicador de base incompleta", () => {
    const html = view();
    const nav = html.match(/<nav [^>]*aria-label="Seções de Marketing".*?<\/nav>/)?.[0] ?? "";
    // Quatro menus com subitens (incluindo IA) e o seletor compacto.
    expect(nav.match(/aria-expanded="false"/g)).toHaveLength(5);
    expect(view("especialista")).toContain('aria-label="Seções de Marketing: Especialista em tráfego"');
    expect(view("jornada")).toContain('aria-label="Seções de Marketing: Jornada dos clientes"');
    expect(nav).not.toContain("Relacionamento");
    expect(view("calls")).not.toContain("Ligações");
    expect(html).toContain("Desempenho das redes");
    expect(html).toContain("Contas conectadas");
    for (const title of ["Visão geral", "Anúncios", "Site e SEO", "Conversões", "Análises com IA"]) {
      expect(nav).toContain(title);
    }
    expect(view("quality")).toContain('aria-label="Seções de Marketing: Qualidade dos leads"');
    expect(view("invalid")).toContain('aria-label="Seções de Marketing: Visão geral"');
    expect(html).toContain("Relatórios");
    expect(html).toContain("Sem base");
    expect(html).toContain("5,00x");
    expect(html).not.toContain("1150,0%");
    expect(html).toContain("A &lt;campanha&gt;");
  });
  it("separa retorno OAuth dos filtros de campanha", () => {
    expect(view(undefined, "meta")).toContain("Listar contas");
    const filtered = view("campaigns", "meta");
    expect(filtered).toContain("Buscar campanha");
    expect(filtered).not.toContain("Listar contas");
    expect(view("accounts")).toContain("Saúde do rastreamento");
  });
  it("mantém qualificação do CRM separada das sugestões da IA", () => {
    expect(view("quality")).toContain("50,0%");
    expect(view("ai")).toContain("Analise a oferta");
    expect(view("ai")).toContain("Modo consultor");
  });
  it("preserva os criativos e não sugere inadimplência sem confirmação", () => {
    const html = renderToStaticMarkup(
      createElement(Detail, {
        data,
        c: campaign,
        back: vi.fn(),
        ask: vi.fn(),
        quality: vi.fn(),
      }),
    );
    expect(html).toContain("Anúncio Y");
    expect(html).toContain("Sem recebimentos vinculados");
    expect(html).not.toContain("a receber");
  });
  it("trata ausência de contas sem sugerir campanhas reais", () => {
    const html = renderToStaticMarkup(
      createElement(Marketing, {
        ...ownerProps,
        accounts: [],
        data: { ...data, campaigns: [], daily: [] },
      }),
    );
    expect(html).toContain("Comece conectando");
    expect(html).not.toContain("5,00x");
  });
});
