import { describe, expect, it } from "vitest";
import {
  centerSections,
  filterSettings,
  findSetting,
} from "@/lib/settings-navigation";
import {
  defaultAlerts,
  quietNow,
  newLogin,
  preferences,
  loginSchema,
  glyphs,
} from "@/lib/settings-center";
import { contactProfileSchema } from "@/lib/contact-profile";
describe("Central de configurações", () => {
  const admin = centerSections({
    modules: true,
    api: true,
    smtp: true,
    calendar: true,
    instagram: true,
    zernio: true,
    permissions: true,
    dataTools: true,
  });
  it("preserva o caminho do acesso, diferencia abas e encontra sinônimos", () => {
    expect(admin).toHaveLength(10);
    expect(findSetting(admin, "/settings", null)?.label).toBe("Visão geral");
    expect(findSetting(admin, "/settings/ai", "voz")?.label).toBe(
      "Áudio e voz",
    );
    expect(filterSettings(admin, "logo")[0]?.links[0]?.label).toBe("Marca");
    expect(filterSettings(admin, "notificacoes")[0]?.links[0]?.label).toBe(
      "Notificações",
    );
    expect(findSetting(admin, "/settings/team/permissions", null)?.label).toBe(
      "Permissões individuais",
    );
    const owner = centerSections({ modules: true, permissions: true, profiles: true });
    expect(findSetting(owner, "/settings/team", "perfis")?.label).toBe("Perfis de acesso");
    expect(admin.flatMap(g=>g.links).some(l=>l.href.endsWith("?aba=perfis"))).toBe(false);
  });
  it("preserva a moeda para o proprietário e oculta a identidade gerenciada", () => {
    const managed = centerSections({ modules: true, profiles: true, managedBrand: true });
    expect(findSetting(managed, "/settings/branding", null)?.label).toBe("Moeda da empresa");
    expect(filterSettings(managed, "logo")).toEqual([]);
    const member = centerSections({ modules: false, managedBrand: true });
    expect(findSetting(member, "/settings/branding", null)).toBeUndefined();
    expect(findSetting(member, "/settings/appearance", null)?.label).toBe("Aparência");
  });
  it("não cria atalhos de administração e canais ausentes", () => {
    const limited = centerSections({ modules: false });
    for (const path of [
      "company",
      "smtp",
      "team/permissions",
      "tiktok",
      "messenger",
      "audit",
      "modules",
      "data",
    ])
      expect(
        limited
          .flatMap((g) => g.links)
          .some((l) => l.href === "/settings/" + path),
      ).toBe(false);
  });
  it("considera uma faixa de silêncio que atravessa a meia-noite", () => {
    const a = { ...defaultAlerts, quiet: true };
    for (const hour of [21, 0, 7])
      expect(quietNow(a, new Date(2026, 0, 2, hour))).toBe(true);
    expect(quietNow(a, new Date(2026, 0, 2, 8))).toBe(false);
    expect(
      preferences.safeParse({ section: "alerts", value: { ...a, to: "25:01" } })
        .success,
    ).toBe(false);
  });
  it("rejeita imagens externas e cores CSS livres", () => {
    const t = newLogin("#123456");
    expect(loginSchema.safeParse(t).success).toBe(true);
    expect(glyphs).toHaveLength(24);
    for (const patch of [
      { logo: "https://example.com/pixel" },
      { photo: "data:image/svg+xml;base64,AA" },
      { first: "red" },
      { background: "Imagem" },
    ])
      expect(loginSchema.safeParse({ ...t, ...patch }).success).toBe(false);
    expect(
      preferences.safeParse({ section: "login", value: null }).success,
    ).toBe(true);
  });
  it("mantém valores personalizados por identificador", () => {
    const id = "fd566944-3462-4c7a-b0d3-4b40a53dec71";
    expect(
      contactProfileSchema.parse({ customFields: { [id]: "VIP" } })
        .customFields?.[id],
    ).toBe("VIP");
    const row = {
      id,
      name: "Faixa",
      type: "Seleção",
      entity: "Contatos",
      members: [],
      options: "A,B",
      active: true,
    };
    expect(
      preferences.safeParse({ section: "fields", value: [row, row] }).success,
    ).toBe(false);
    expect(
      preferences.safeParse({ section: "fields", value: [row] }).success,
    ).toBe(true);
  });
});
it("preserva preferências anteriores e habilita alertas visuais do supervisor", () => {
  const events = { ...defaultAlerts.events, task: { visible: false, sound: true, desktop: false } };
  Reflect.deleteProperty(events, "incident");
  const parsed = preferences.parse({ section: "alerts", value: { ...defaultAlerts, events } });
  expect(parsed.value).toMatchObject({ events: { task: events.task, incident: { visible: true, sound: false, desktop: false } } });
});
