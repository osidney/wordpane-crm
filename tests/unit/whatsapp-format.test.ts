import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LinkedText } from "@/components/inbox/linked-text";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { formatWhatsAppSelection, splitWhatsAppText } from "@/lib/whatsapp-format";

describe("formatação de mensagens de WhatsApp", () => {
  it("marca somente o texto útil, preserva espaços e pode remover o formato", () => {
    const formatted = formatWhatsAppSelection("Olá, Sidney! Bom dia.", 4, 11, "bold");
    expect(formatted).toEqual({ value: "Olá, *Sidney*! Bom dia.", start: 6, end: 12 });
    expect(formatWhatsAppSelection(formatted.value, formatted.start, formatted.end, "bold"))
      .toEqual({ value: "Olá, Sidney! Bom dia.", start: 5, end: 11 });
  });

  it("insere os marcadores junto ao cursor sem partir um emoji", () => {
    expect(formatWhatsAppSelection("Olá 👋", 6, 6, "italic"))
      .toEqual({ value: "Olá 👋__", start: 7, end: 7 });
  });

  it("formata e desformata linhas completas, mantendo a linha seguinte", () => {
    const original = "Introdução\nPrimeiro\nSegundo\nFim";
    const formatted = formatWhatsAppSelection(original, 11, 28, "number");
    expect(formatted.value).toBe("Introdução\n1. Primeiro\n2. Segundo\nFim");
    expect(formatWhatsAppSelection(formatted.value, formatted.start, formatted.end, "number").value).toBe(original);
    expect(formatWhatsAppSelection("Frase\noutra", 2, 2, "quote"))
      .toEqual({ value: "> Frase\noutra", start: 7, end: 7 });
  });

  it("preserva texto comum e links com parâmetros e formata código", () => {
    expect(splitWhatsAppText("Acesse https://example.com/?a=*teste* e use `<ok>`"))
      .toEqual([{ format: "plain", text: "Acesse https://example.com/?a=*teste* e use " }, { format: "code", text: "<ok>" }]);
    expect(splitWhatsAppText("Exemplo: ```uma\nduas```"))
      .toEqual([{ format: "plain", text: "Exemplo: " }, { format: "code", text: "uma\nduas" }]);
  });

  it("renderiza estilos, lista, citação e links sem interpretar HTML", () => {
    const html = renderToStaticMarkup(createElement(LinkedText, {
      whatsapp: true,
      text: "*_Oferta_* ~anterior~\n- Visite https://example.com\n> `<script>`",
    }));
    expect(html).toContain("<strong><em>Oferta</em></strong>");
    expect(html).toContain("<s>anterior</s>");
    expect(html).toContain('• Visite <a href="https://example.com"');
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(renderToStaticMarkup(createElement(LinkedText, { text: "*Oferta*" }))).toBe("*Oferta*");
  });

  it("usa controles acessíveis que não enviam o formulário", () => {
    const html = renderToStaticMarkup(createElement(WhatsAppTextarea, {
      label: "Mensagem", name: "text", value: "*Oferta*", maxLength: 950,
    }));
    expect(html.match(/type="button"/g)).toHaveLength(8);
    expect(html).toContain('aria-label="Formatação do WhatsApp"');
    expect(html).toContain('name="text"');
    expect(html).toContain("*Oferta*</textarea>");
    expect(html).not.toContain("Sublinhado");
  });
});
