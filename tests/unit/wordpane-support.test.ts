import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import SupportPage from "@/app/(app)/suporte/page";
import { getSessionOrNull } from "@/lib/auth/session";
import { presets } from "@/lib/auth/crm-access";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { newLogin } from "@/lib/settings-center";
import { getBranding, isBrandingManaged } from "@/server/branding";
import { supportDestination } from "@/server/wordpane-support";
import {
  impacts, supportContext, supportDraft, supportHref, supportTypes,
} from "@/lib/wordpane-support";

const sql = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/server/branding", () => ({ getBranding: vi.fn(), isBrandingManaged: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: vi.fn() }));
vi.mock("@/components/ui/activity-bell", () => ({ ActivityBell: () => null }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url); } }));

const owner = { organizationId: "empresa", role: "owner", userId: "titular" };
const member = { ...owner, role: "member", access: {
  policy: presets.Atendimento!, memberId: "equipe", confidential: true,
} };
const initial = {
  type: supportTypes[1], impact: impacts[2], subject: "Falha ao salvar",
  message: "O botão não responde.", context: false,
};
const render = async (area = "contacts") =>
  renderToStaticMarkup(await SupportPage({ searchParams: Promise.resolve({ area }) }));
const theme = newLogin(DEFAULT_BRANDING.accent);

beforeEach(() => {
  vi.mocked(getSessionOrNull).mockResolvedValue(owner);
  vi.mocked(isBrandingManaged).mockResolvedValue(false);
  vi.mocked(getBranding).mockResolvedValue(DEFAULT_BRANDING);
  sql.mockReset().mockResolvedValue([]);
});

describe("Ajuda e suporte do CRM", () => {
  it("oculta a edição de login e ignora os canais da marca local durante a gestão pelo parceiro", async () => {
    vi.mocked(isBrandingManaged).mockResolvedValue(true);
    vi.mocked(getBranding).mockResolvedValue({ ...DEFAULT_BRANDING, managed: true, name: "Aurora" });
    const html = await render();
    expect(html).not.toContain("/settings/branding");
    expect(html).not.toContain("cliente.wordpanecrm.com.br");
    expect(sql.mock.calls.some(([query]) => String(query).includes("crm_preference"))).toBe(false);
  });

  it("exige sessão antes de consultar o canal da organização", async () => {
    vi.mocked(getSessionOrNull).mockResolvedValue(null);
    await expect(render()).rejects.toThrow("/login");
    expect(sql).not.toHaveBeenCalled();
  });

  it("monta os atalhos da Área de clientes e mantém o atendimento fora do portal", async () => {
    const html = await render();
    expect(html).toContain("Suporte do CRM");
    expect(html).toContain("Revisar pedido");
    expect(html).toContain("Contatos · CRM v");
    expect(html).toContain('href="https://cliente.wordpanecrm.com.br/suporte/novo"');
    expect(html).toContain('href="https://cliente.wordpanecrm.com.br/suporte"');
    expect(html).toContain('href="https://cliente.wordpanecrm.com.br/suporte?situacao=waiting_customer"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toMatch(/\/portal|[?&]cliente=|titular@/);
    expect(getBranding).toHaveBeenCalledWith("empresa");
    expect(sql.mock.calls[0]?.slice(1)).toEqual(["empresa", "login", ""]);
    expect(sql.mock.calls[1]?.slice(1)).toEqual(["empresa"]);
  });

  it("respeita a origem vinculada sem inferir outra empresa ou enviar a tela de origem", async () => {
    sql.mockResolvedValueOnce([]).mockResolvedValueOnce([{ origin: "https://area.example" }]);
    expect(await supportDestination("empresa")).toEqual({
      kind: "area", create: "https://area.example/suporte/novo",
      history: "https://area.example/suporte", waiting: "https://area.example/suporte?situacao=waiting_customer",
    });
  });

  it("prioriza Ajuda e suporte do login do CRM sem acrescentar dados ao endereço", async () => {
    const helpUrl = "https://ajuda.example/pedidos?canal=crm";
    sql.mockResolvedValueOnce([{ revision: 1, value: { ...theme, helpUrl } }]);
    const html = await render();
    expect(html).toContain('href="' + helpUrl + '"');
    expect(html).not.toContain("wordpanecrm.com.br");
    expect(sql).toHaveBeenCalledTimes(1);
  });

  it("aceita o tema de login restaurado e evita destinos externos se a configuração falhar", async () => {
    sql.mockResolvedValueOnce([{ revision: 2, value: null }]);
    expect((await supportDestination("empresa")).kind).toBe("area");
    sql.mockResolvedValueOnce([{ revision: 1, value: { ...theme, helpUrl: "javascript:alert(1)" } }]);
    expect(await supportDestination("empresa")).toEqual({ kind: "manager" });
    sql.mockRejectedValueOnce(new Error("indisponível"));
    expect(await supportDestination("empresa")).toEqual({ kind: "manager" });
  });

  it.each(["http://area.example", "https://senha@area.example", "https://area.example/caminho", "inválida"])(
    "recusa uma origem vinculada inválida, %s", async (origin) => {
      sql.mockResolvedValueOnce([]).mockResolvedValueOnce([{ origin }]);
      expect(await supportDestination("empresa")).toEqual({ kind: "manager" });
    },
  );

  it("respeita a marca própria e reserva a orientação de configuração ao proprietário", async () => {
    vi.mocked(getBranding).mockResolvedValue({ ...DEFAULT_BRANDING, name: "CRM da equipe" });
    const html = await render();
    expect(html).not.toContain("wordpanecrm.com.br");
    expect(html).toContain("/settings/branding?aba=login");
    vi.mocked(getSessionOrNull).mockResolvedValue(member);
    expect(await render()).not.toContain("/settings/branding");
    vi.mocked(getBranding).mockResolvedValue({ ...DEFAULT_BRANDING, logo: { mime: "image/png", version: 1 } });
    expect(await supportDestination("empresa")).toEqual({ kind: "manager" });
    vi.mocked(getBranding).mockResolvedValue(DEFAULT_BRANDING);
    sql.mockResolvedValueOnce([{revision: 1, value: {...theme, logo: "data:image/png;base64,AAAA"}}]);
    expect(await supportDestination("empresa")).toEqual({ kind: "manager" });
  });

  it("usa só o módulo do menu e revalida o acesso antes de sugerir contexto", () => {
    const items = [{href: "/inbox"}];
    expect(supportHref("/inbox/123?token=secreto", items)).toBe("/suporte?area=inbox");
    expect(supportHref("/settings/channels", items)).toBe("/suporte");
    expect(supportContext(member, "inbox")).toMatch(/^Caixa de entrada · CRM v/);
    for (const key of ["agent", "finance", "settings", ["inbox"], "inbox/123", "__proto__"]) {
      expect(supportContext(member, key)).toEqual(supportContext(member, undefined));
    }
  });

  it("monta uma prévia dentro dos limites da Área de clientes e inclui contexto só por opção", () => {
    const context = supportContext(owner, "contacts");
    expect(supportDraft(initial, context)).toEqual({
      subject: initial.subject,
      description: [initial.type, initial.impact, "", initial.message].join("\n"),
    });
    const draft = supportDraft({ ...initial, context: true, message: "a".repeat(5000) }, context);
    if ("error" in draft) throw Error(draft.error);
    expect(draft.description).toContain(context);
    expect(draft.description.length).toBeLessThanOrEqual(6000);
    expect(supportDraft({ ...initial, subject: "x".repeat(141) }, context)).toHaveProperty("error");
  });

  it.each(["  ", "senha=secreta", "Token: teste", "https://example.test/privado", "teste@example.test", "(11) 90000-0000"])(
    "pede revisão sem reproduzir texto sensível ou vazio, %s", (message) => {
      const draft = supportDraft({ ...initial, message }, "CRM");
      expect(draft).toHaveProperty("error");
      expect(draft).not.toHaveProperty("description");
    },
  );
});
