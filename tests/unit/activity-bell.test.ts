import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PageHeader } from "@/components/ui/page-header";
import { ConversationSoundButton } from "@/components/inbox/conversation-sound-button";
import { DayShortcuts } from "@/components/my-day/shortcuts";

it("o cabeçalho compartilhado só apresenta ações da própria tela", () => {
  const profile = renderToStaticMarkup(createElement(PageHeader, { title: "Meu perfil" }));
  expect(profile).not.toContain("crm-band-actions");
  expect(profile).not.toContain("wp-notification-button");

  for (const variant of ["featured", "standard"] as const) {
    const html = renderToStaticMarkup(createElement(PageHeader, {
      title: "Equipe", variant, actions: createElement("button", null, "Convidar"),
    }));
    expect(html).toContain(">Convidar</button>");
    expect(html).not.toContain("wp-notification-button");
  }
});

it("Meu dia tem um único sino mesmo sem outros atalhos disponíveis", () => {
  for (const enabled of [false, true]) {
    const html = renderToStaticMarkup(createElement(DayShortcuts, {
      tasks: enabled, owner: enabled, agenda: enabled ? "/agenda" : null,
    }));
    expect(html.match(/wp-notification-button/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Notificações"');
    expect(html.includes("Nova tarefa")).toBe(enabled);
  }
});

it("a conversa identifica a ação de silenciar pelo ícone de volume", () => {
  const html = renderToStaticMarkup(createElement(ConversationSoundButton, { id: "teste" }));
  expect(html).toContain('aria-label="Silenciar esta conversa"');
  expect(html).toContain("lucide-volume");
  expect(html).not.toContain("lucide-bell");
});
