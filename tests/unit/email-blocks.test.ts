import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EmailEditor, EmailTemplates } from "@/components/email-marketing/editor";
import {
  defaultEmailBlocks as defaults,
  emailBlockSchema,
  emailBlocksSchema,
  emailTemplates,
  emailLinks,
  emailLinkLabels,
  personalize,
  renderEmail,
  seedEmail,
  validateEmailContent,
  type EmailBlock,
  buttonTextColor,
} from "@/lib/email-marketing/blocks";

const options = {
  name: "Ana Martins",
  company: "WordPane",
  sender: "Loja",
  preheader: "Uma seleção para {{primeiro_nome}}",
  baseUrl: "https://crm.example.org",
  unsubscribeUrl: "https://crm.example.org/unsubscribe/ab",
  preferencesUrl: "https://crm.example.org/preferences/ab",
};
const button = { ...defaults.button, href: "https://loja.example.org/kit?p=1&q=2" };
describe("E-mail marketing • blocos", () => {
  it("permite salvar rascunhos incompletos e exige o preenchimento para enviar", () => {
    expect(emailBlocksSchema.safeParse([]).success).toBe(true);
    expect(validateEmailContent([])).toMatch(/conteúdo/);
    expect(validateEmailContent([defaults.space, defaults.logo])).toMatch(/conteúdo/);
    expect(validateEmailContent(seedEmail())).toMatch(/link do botão/);
    expect(validateEmailContent([{ ...button, text: " " }])).toMatch(/texto/);
    expect(validateEmailContent([button])).toBeNull();
    expect(validateEmailContent([{ ...defaults.couple, note: "" }])).toMatch(/segunda coluna/);
    expect(() => renderEmail(seedEmail(), options)).toThrow(/link/);
  });
  it("renderiza todos os seis modelos com versões em HTML e texto puro", () => {
    expect(emailTemplates).toHaveLength(6);
    for (const template of emailTemplates) {
      const blocks = template.blocks.map((b) => (b.type === "button" ? { ...b, href: button.href } : b));
      expect(emailBlocksSchema.parse(blocks)).toEqual(blocks);
      const result = renderEmail(blocks, options);
      expect(result.html).toContain("Uma seleção para Ana");
      expect(result.html).toContain("https://loja.example.org/kit?p=1&amp;q=2");
      expect(result.html).not.toContain("{{primeiro_nome}}");
      for (const version of [result.html, result.text]) {
        expect(version).toContain(options.unsubscribeUrl);
        expect(version).toContain(options.preferencesUrl);
      }
      expect(result.text).toContain(button.href);
      expect(result.html).not.toContain(".svg");
    }
  });
  it.each([
    "javascript:alert(1)",
    "//dominio.test",
    "data:text/html,<p>X</p>",
    "https://user:senha@exemplo.test",
    'https://site.test" autofocus="',
    "https:\\\\host",
    "file:///private",
    "http://without-tls.test",
  ])("recusa destinos e imagens inseguros %s", (url) => {
    expect(emailBlockSchema.safeParse({ ...button, href: url }).success).toBe(false);
    expect(emailBlockSchema.safeParse({ ...defaults.image, src: url }).success).toBe(false);
  });
  it("impede atributos de estilo e limites incompatíveis", () => {
    expect(emailBlockSchema.safeParse({ ...button, color: "#fff;display:none" }).success).toBe(false);
    expect(emailBlockSchema.safeParse({ ...defaults.space, size: 999999 }).success).toBe(false);
    expect(emailBlocksSchema.safeParse(Array(61).fill(defaults.text)).success).toBe(false);
    expect(buttonTextColor("#ffffff")).toBe("#101917");
    expect(buttonTextColor("#104e3b")).toBe("#ffffff");
  });
  it("personaliza sem reprocessar variáveis e evita interpolar conteúdo HTML", () => {
    expect(personalize("{{primeiro_nome}} • {{nome}} • {{empresa}}", " Ana\nMartins ", "Loja")).toBe(
      "Ana • Ana Martins • Loja",
    );
    expect(personalize("{{primeiro_nome}}", "  ")).toBe("cliente");
    expect(personalize("{{primeiro_nome}}", "{{empresa}}", "Teste")).toBe("{{empresa}}");
    const { html, text } = renderEmail(
      [
        defaults.title,
        { ...defaults.text, text: "<script>um</script>\n{{empresa}}" },
        { ...defaults.image, text: "", note: "", alt: '" onerror="x' },
      ],
      { ...options, name: "<b>Ana</b>", company: "Empresa & Filhos", sender: '"Loja" <test>' },
    );
    expect(html).toContain("Olá, &lt;b&gt;Ana&lt;/b&gt;!");
    expect(html).toContain("&lt;script&gt;um&lt;/script&gt;<br>Empresa &amp; Filhos");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('" onerror="');
    expect(html).toContain("https://crm.example.org/email-marketing/serra.jpg");
    expect(text).toContain("Empresa & Filhos");
  });
  it("compartilha a ordenação com o redirecionamento e não atribui preferências nem descadastro a vendas", () => {
    const next = "https://loja.example.org/promo";
    const blocks: EmailBlock[] = [
      button,
      { ...defaults.image, href: next, src: "https://img.example.org/art.jpg" },
      { ...button, text: "Outro botão" },
      { ...defaults.social, href: next },
    ];
    expect(emailLinks(blocks)).toEqual([button.href, next]);
    expect(emailLinkLabels(blocks)).toEqual([
      { url: button.href, name: button.text },
      { url: next, name: defaults.image.text },
    ]);
    const tracked: string[] = [];
    const rendered = renderEmail(blocks, {
      ...options,
      track: (url, index) => {
        tracked.push(url);
        return `https://crm.example.org/abc?link=${index}`;
      },
      trackingPixel: "https://crm.example.org/abc?open=1",
    });
    expect(tracked).toEqual([button.href, next]);
    for (const value of [rendered.html, rendered.text]) {
      expect(value).toContain("https://crm.example.org/abc?link=0");
      expect(value).toContain("https://crm.example.org/abc?link=1");
      expect(value).not.toContain(button.href);
      expect(value).toContain(options.unsubscribeUrl);
    }
    expect(rendered.html).toContain("https://crm.example.org/abc?open=1");
    expect(rendered.html).toContain("https://img.example.org/art.jpg");
    expect(rendered.text).not.toContain("?open=1");
  });
  it("rejeita redirecionamentos e descadastros sem URL de sistema válida", () => {
    expect(() => renderEmail([button], { ...options, track: () => "mailto:abc@example.org" })).toThrow();
    expect(() => renderEmail([button], { ...options, unsubscribeUrl: "javascript:alert(0)" })).toThrow();
  });
  it("apresenta editor, operações por teclado e biblioteca sem compartilhar blocos salvos com modelos", () => {
    const noop = () => {},
      asyncNoop = async () => {};
    const templates = [
      { id: "123", name: "Cabeçalho interno", blocks: [defaults.logo], kind: "block" as const },
    ];
    const page = renderToStaticMarkup(
      createElement(EmailEditor, {
        templates,
        name: "Campanha de maio",
        sender: "Loja",
        blocks: seedEmail(),
        subject: "Ofertas",
        preheader: "Seleção do mês",
        dirty: true,
        onChange: noop,
        onTemplates: noop,
        onSettings: noop,
        onContinue: noop,
        onSave: asyncNoop,
        onDraft: asyncNoop,
        onTest: asyncNoop,
      }),
    );
    for (const label of [
      "Campanha de maio",
      "Salvar rascunho",
      "Mover para cima",
      "Duplicar bloco",
      "Desfazer",
      "Texto do botão",
      "Salvar modelo",
      "Salvos (1)",
    ])
      expect(page).toContain(label);
    const gallery = renderToStaticMarkup(
      createElement(EmailTemplates, { templates, onUse: noop, onEditor: noop }),
    );
    expect(gallery).toContain("Boas-vindas ao clube");
    expect(gallery).not.toContain("Cabeçalho interno");
  });
});
it("aceita somente artes locais com identificador válido e resolve a base da instalação no envio", () => {
  const src = "/api/email-marketing/assets?id=2c7d5313-69c9-4f0d-9258-32b000000000";
  const html = renderEmail(
    [
      { ...defaults.logo, src },
      { ...defaults.image, text: "", note: "", src },
      { ...defaults.product, src },
    ],
    { ...options, baseUrl: "http://127.0.0.1:3220" },
  ).html;
  expect(html.split("http://127.0.0.1:3220" + src)).toHaveLength(4);
  for (const unsafe of ["/api/media?id=arquivo", "//outro.test/imagem", src + "/..", src + "&id=outro"])
    expect(emailBlockSchema.safeParse({ ...defaults.image, src: unsafe }).success).toBe(false);
  expect(emailBlockSchema.safeParse({ ...button, href: src }).success).toBe(false);
});
