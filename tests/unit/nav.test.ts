import { describe, expect, it } from "vitest";
import {
  activeSettingsLink,
  appNavGroups,
  CUSTOM_MENU,
  MENU_SEPARATOR,
  menuOrderEntries,
  isNavActive,
  orderNavGroups,
  SETTINGS_ITEM,
  settingsSections,
} from "@/lib/nav";

/**
 * #87 — El menú agrupado y Ajustes en tres secciones. Lo que aparece y lo
 * que no lo deciden las banderas (`AGENDA`, `CHANNELS`, `ATRIBUCION`) y el
 * rol; aquí se afirma sobre el modelo, sin dibujar nada.
 */

const labels = (groups: { items: { label: string }[] }[]) =>
  groups.map((g) => g.items.map((i) => i.label));

describe("barra lateral agrupada", () => {
  it("mostra o menu padrão com os módulos opcionais desativados", () => {
    expect(labels(appNavGroups({ role: "member" }))).toEqual([
      ["Meu dia", "Caixa de entrada", "Pipeline", "Contatos"],
      ["Resultados"],
      ["Agente", "Laboratório"],
    ]);
  });

  it("segue a sequência e os dois separadores do padrão com todos os módulos ativos", () => {
    const groups = appNavGroups({
      role: "owner", tasks: true, agenda: true, mailbox: true, prospecting: true,
      proposals: true, campaigns: true, recurring: true,
    });
    expect(menuOrderEntries(groups)).toEqual([
      "/meu-dia", "/inbox", "/tarefas", "/agenda", "/pipeline", "/contacts", "/emails",
      "/prospeccao", "/propostas", "/campanhas", MENU_SEPARATOR, "/recorrencias", "/results",
      MENU_SEPARATOR, "/onboarding", "/agent", "/lab",
    ]);
  });

  it("insere a Agenda antes do Pipeline ao ativar o módulo", () => {
    const [trabajo] = appNavGroups({ agenda: true, role: "member" });
    expect(trabajo!.items.map((i) => i.label)).toEqual([
      "Meu dia",
      "Caixa de entrada",
      "Agenda",
      "Pipeline",
      "Contatos",
    ]);
    expect(trabajo!.items[2]!.href).toBe("/agenda");
  });

  it("la guía de inicio abre el grupo Agente solo para quien configura", () => {
    for (const role of ["owner", "admin"]) {
      const agente = appNavGroups({ role })[2]!;
      expect(agente.items[0]).toMatchObject({ href: "/onboarding", label: "Guia de início" });
    }
    for (const role of ["member", null, undefined]) {
      const agente = appNavGroups({ role })[2]!;
      expect(agente.items.map((i) => i.href)).not.toContain("/onboarding");
    }
  });

  it("solo la Bandeja lleva el contador y Ajustes queda fuera de los grupos", () => {
    const todos = appNavGroups({ agenda: true, role: "owner" }).flatMap((g) => g.items);
    expect(todos.filter((i) => i.badge).map((i) => i.href)).toEqual(["/inbox"]);
    expect(todos.map((i) => i.href)).not.toContain("/settings");
    expect(SETTINGS_ITEM.href).toBe("/settings");
    // Cada entrada trae su icono: el renglón lo pinta sin condicionar.
    for (const item of [...todos, SETTINGS_ITEM]) expect(item.icon).toBeDefined();
  });

  it("una ruta hija activa su entrada, y /settings no activa nada más", () => {
    expect(isNavActive("/inbox/cv_123", "/inbox")).toBe(true);
    expect(isNavActive("/inbox", "/inbox")).toBe(true);
    expect(isNavActive("/inboxes", "/inbox")).toBe(false);
    expect(isNavActive("/settings/ai", "/settings")).toBe(true);
    expect(isNavActive("/settings/ai", "/agent")).toBe(false);
  });

  it("conserva encabezados y separadores cuando el usuario reordena el menú", () => {
    const defaults = appNavGroups({ role: "member" });
    const reorderedWithin = orderNavGroups(defaults, [
      "/inbox",
      "/meu-dia",
      "/pipeline",
      "/contacts",
      "/lab",
      "/agent",
      "/results",
    ]);
    expect(labels(reorderedWithin)).toEqual([
      ["Caixa de entrada", "Meu dia", "Pipeline", "Contatos"],
      ["Laboratório", "Agente"],
      ["Resultados"],
    ]);

    const crossed = orderNavGroups(defaults, [
      "/results",
      "/inbox",
      "/meu-dia",
    ]);
    expect(labels(crossed)).toEqual([
      ["Resultados"],
      ["Caixa de entrada", "Meu dia", "Pipeline", "Contatos"],
      ["Agente", "Laboratório"],
    ]);
  });

  it("expõe os separadores existentes e respeita as novas posições", () => {
    const defaults = appNavGroups({ role: "member" });
    expect(menuOrderEntries(defaults).filter((entry) => entry === MENU_SEPARATOR)).toHaveLength(2);
    const custom = ["/meu-dia", "/contacts", MENU_SEPARATOR, "/pipeline", MENU_SEPARATOR, "/results"];
    const groups = orderNavGroups(defaults, [CUSTOM_MENU, ...custom]);
    expect(menuOrderEntries(groups)).toEqual([
      ...custom, "/inbox", "/agent", "/lab",
    ]);
  });

  it("oferece um módulo recém-ativado sem alterar a ordem personalizada", () => {
    const saved = [CUSTOM_MENU, "/contacts", "/inbox", MENU_SEPARATOR, "/meu-dia"];
    const inactive = menuOrderEntries(orderNavGroups(appNavGroups({ role: "member" }), saved));
    expect(inactive).not.toContain("/emails");
    const active = menuOrderEntries(orderNavGroups(appNavGroups({ role: "member", mailbox: true }), saved));
    expect(active.filter(entry => entry !== "/emails")).toEqual(inactive);
    expect(active.filter(entry => entry === "/emails")).toHaveLength(1);
  });

  it("mantém a ordem personalizada quando todos os separadores são removidos", () => {
    const defaults = appNavGroups({ role: "member" });
    const groups = orderNavGroups(defaults, [CUSTOM_MENU, "/inbox", "/propostas", "/meu-dia"]);
    expect(groups).toHaveLength(1);
    expect(menuOrderEntries(groups)).toEqual([
      "/inbox", "/meu-dia", "/pipeline", "/contacts", "/results", "/agent", "/lab",
    ]);
  });
});

describe("ajustes en tres secciones", () => {
  const links = (s: { title: string; links: { label: string }[] }[]) =>
    Object.fromEntries(s.map((x) => [x.title, x.links.map((l) => l.label)]));

  it("con todo apagado: Canales, Agente y Negocio con lo mínimo", () => {
    const sections = settingsSections({});
    expect(sections.map((s) => s.title)).toEqual(["Canais", "Agente", "Negócio"]);
    expect(links(sections)).toEqual({
      Canais: ["WhatsApp oficial"],
      Agente: ["IA"],
      Negócio: ["Marca", "Aparência", "Modelos", "Respostas rápidas", "Equipe"],
    });
  });

  it("cada bandera añade su enlace en su sección y en ninguna otra", () => {
    // 023: con un canal social, "Status" abre la sección.
    expect(links(settingsSections({ messenger: true }))).toEqual({
      Canais: ["Status", "WhatsApp oficial", "Messenger"],
      Agente: ["IA"],
      Negócio: ["Marca", "Aparência", "Modelos", "Respostas rápidas", "Equipe"],
    });
    expect(links(settingsSections({ instagram: true })).Canais).toEqual([
      "Status",
      "WhatsApp oficial",
      "Instagram",
    ]);
    expect(
      links(settingsSections({ instagram: true, messenger: true, tiktok: true })).Canais
    ).toEqual(["Status", "WhatsApp oficial", "Instagram", "Messenger", "TikTok"]);
    expect(links(settingsSections({ modules: true }))).toEqual({
      Canais: ["WhatsApp oficial"],
      Agente: ["IA"],
      Negócio: ["Módulos", "Marca", "Aparência", "Modelos", "Respostas rápidas", "Equipe", "Funis e conversões"],
    });
    expect(links(settingsSections({ atribucion: true }))).toEqual({
      Canais: ["WhatsApp oficial"],
      Agente: ["IA"],
      Negócio: ["Marca", "Aparência", "Modelos", "Respostas rápidas", "Equipe", "Anúncios"],
    });
    expect(links(settingsSections({ uazapi: true }))).toEqual({
      Canais: ["WhatsApp oficial", "WhatsApp Uazapi"],
      Agente: ["IA"],
      Negócio: ["Marca", "Aparência", "Modelos", "Respostas rápidas", "Equipe"],
    });
  });

  it("uazapi añade WhatsApp Uazapi en Canais tras WhatsApp y gana en ruta activa frente a Módulos", () => {
    const sections = settingsSections({ uazapi: true, modules: true, instagram: true });
    expect(sections[0]!.links.map((l) => l.label)).toEqual([
      "Status",
      "WhatsApp oficial",
      "WhatsApp Uazapi",
      "Instagram",
    ]);
    expect(activeSettingsLink(sections, "/settings/modules/uazapi")).toEqual({
      href: "/settings/modules/uazapi",
      label: "WhatsApp Uazapi",
    });
    expect(activeSettingsLink(sections, "/settings/modules/calendar")).toEqual({
      href: "/settings/modules",
      label: "Módulos",
    });
  });

  it("con todo encendido, cada pantalla de Ajustes tiene exactamente un enlace", () => {
    const all = settingsSections({
      modules: true,
      atribucion: true,
      instagram: true,
      messenger: true,
      tiktok: true,
    })
      .flatMap((s) => s.links)
      .map((l) => l.href);
    expect(new Set(all).size).toBe(all.length);
    expect(all.sort()).toEqual(
      [
        "/settings/channels",
        "/settings/whatsapp",
        "/settings/instagram",
        "/settings/messenger",
        "/settings/tiktok",
        "/settings/ai",
        "/settings/modules",
        "/settings/funnels",
        "/settings/branding",
        "/settings/appearance",
        "/settings/templates",
        "/settings/quick-replies",
        "/settings/team",
        "/settings/ads",
      ].sort()
    );
  });

  it("el Laboratorio no está en Ajustes: sigue en el menú principal", () => {
    const hrefs = settingsSections({ modules: true, atribucion: true, messenger: true })
      .flatMap((s) => s.links)
      .map((l) => l.href);
    expect(hrefs).not.toContain("/lab");
    expect(appNavGroups({ role: "owner" }).flatMap((g) => g.items).map((i) => i.href)).toContain("/lab");
  });

  it("mostra a central de integrações para quem configura", () => {
    expect(activeSettingsLink(settingsSections({ api: true }), "/settings/api")).toEqual({
      href: "/settings/api",
      label: "Integrações e IA",
    });
    expect(activeSettingsLink(settingsSections({}), "/settings/api")).toBeUndefined();
  });
});

it("preserva Status e Zernio sem atalhos de redes ainda não conectadas", () => {
  const links = settingsSections({socialStatus:true,zernio:true})[0]!.links;
  expect(links.map(l=>l.href)).toEqual(["/settings/channels","/settings/whatsapp","/settings/zernio"]);
});
