import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { availableComposerActions, ComposerActions } from "@/components/inbox/composer-actions";

describe("Ações da conversa", () => {
  it("oculta o botão quando não há ação disponível e respeita o envio em curso", () => {
    const props = { onOpen: vi.fn(), disabled: false };
    expect(renderToStaticMarkup(createElement(ComposerActions, props))).toBe("");
    const html = renderToStaticMarkup(createElement(ComposerActions, { ...props, attach: vi.fn(), disabled: true }));
    expect(html).toContain('aria-label="Mais ações"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('disabled=""');
    expect(props.onOpen).not.toHaveBeenCalled();
  });

  it("permite agendar sem loja ou anexo e compartilhar o cardápio sem habilitar a loja", () => {
    const schedule = vi.fn();
    const food = vi.fn();
    expect(availableComposerActions({ schedule }).map(item => item.label)).toEqual(["Agendar atendimento"]);
    const options = availableComposerActions({ food, schedule });
    expect(options.map(item => item.label)).toEqual(["Enviar cardápio", "Agendar atendimento"]);
    options[0]?.run?.();
    expect(food).toHaveBeenCalledTimes(1);
    expect(schedule).not.toHaveBeenCalled();
  });

  it("mantém atalhos comerciais distintos sem executar ações ao montar o menu", () => {
    const actions = {
      attach: vi.fn(), product: vi.fn(), food: vi.fn(), orders: vi.fn(),
      billing: vi.fn(), proposal: vi.fn(), schedule: vi.fn(),
    };
    const options = availableComposerActions(actions);
    expect(options.map(item => item.label)).toEqual([
      "Anexar arquivo", "Enviar produto da loja", "Enviar cardápio", "Compartilhar pedido",
      "Enviar cobrança", "Enviar proposta", "Agendar atendimento",
    ]);
    for (const [index, callback] of Object.values(actions).entries()) {
      expect(options[index]?.run).toBe(callback);
      expect(callback).not.toHaveBeenCalled();
    }
  });
});
