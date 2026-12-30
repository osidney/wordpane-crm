import { settingsSections, type SettingsSection } from "./nav";

/** O atalho de status usa somente o ID interno da instância. */
export function wameSettingsHref(accountKey?: string) {
  const id = accountKey?.match(/^wame-([a-f0-9-]{36})$/i)?.[1];
  return id ? "/settings/wame?instancia=" + id : "/settings/wame";
}

export type MenuOptions = Parameters<typeof settingsSections>[0] & {
  managedBrand?: boolean;
  permissions?: boolean;
  profiles?: boolean;
  calendar?: boolean;
  followups?: boolean;
  dataTools?: boolean;
};
export function centerSections(options: MenuOptions) {
  const all = settingsSections(options),
    admin = options.modules;
  const channelLinks = all.find((g) => g.title === "Canais")?.links ?? [];
  const entry = (label: string, key: string, allowed = true) =>
    allowed ? [{ href: "/settings/" + key, label }] : [];
  const result: SettingsSection[] = [
    {
      title: "Geral",
      links: [
        ...entry("Visão geral", "", !!admin),
        ...entry("Empresa", "company", !!admin),
        ...entry(options.managedBrand ? "Moeda da empresa" : "Marca", "branding", !options.managedBrand || !!options.profiles),
        ...entry("Aparência", "appearance"),
        ...entry("Etiquetas", "etiquetas"),
        ...entry("Instalar CRM", "apps"),
      ],
    },
    { title: "Canais", links: channelLinks },
    {
      title: "Inteligência artificial",
      links: [
        ...entry("Central de IA", "ai"),
        ...entry("Modelos de IA", "ai?aba=modelos"),
        ...entry("Áudio e voz", "ai?aba=voz"),
        ...entry("Consumo", "usage", !!admin),
      ],
    },
    {
      title: "Atendimento",
      links: [
        ...entry("Horários", "modules/calendar", !!admin && !!options.calendar),
        ...entry("SLA", "modules/sla", !!admin),
        ...entry("Notificações", "alerts"),
        ...entry("Respostas rápidas", "quick-replies"),
      ],
    },
    {
      title: "Comercial",
      links: admin
        ? [
            ...entry("Funis de vendas e conversões", "funnels"),
            ...entry("Campos personalizados", "fields"),
            ...entry("Origens", "sources"),
            ...entry("Anúncios", "ads", !!options.atribucion),
          ]
        : [],
    },
    {
      title: "Comunicação",
      links: [
        ...entry("Servidor SMTP", "smtp", !!options.smtp),
        ...entry("Modelos de e-mail", "smtp?aba=modelos", !!options.smtp),
        ...entry("Modelos de WhatsApp", "templates"),
      ],
    },
    {
      title: "Equipe e acesso",
      links: [
        ...entry("Usuários", "team"),
        ...entry("Perfis de acesso", "team?aba=perfis", !!options.profiles),
        ...entry(
          "Departamentos",
          "departments",
          !!admin && !!options.permissions,
        ),
        ...entry("Permissões individuais", "team/permissions", !!options.permissions),
        ...entry("Segurança", "security"),
      ],
    },
    {
      title: "Automações",
      links: [
        ...entry("Aniversários", "birthdays", !!options.birthdays),
        ...entry(
          "Follow-ups",
          "modules/followup",
          !!admin && !!options.followups,
        ),
        ...entry("Regras automáticas", "rules", !!admin),
      ],
    },
    {
      title: "Integrações",
      links: options.api
        ? [
            ...entry("Aplicativos externos", "api"),
            ...entry("API e MCP", "api?aba=api"),
            ...entry("Webhooks", "api?aba=webhooks"),
            ...entry("Histórico de eventos", "api?aba=atividade"),
          ]
        : [],
    },
    {
      title: "Sistema",
      links: admin
        ? [
            ...entry("Módulos", "modules"),
            ...entry("Importar e exportar", "data", !!options.dataTools),
            ...entry("Auditoria", "audit"),
          ]
        : [],
    },
  ];
  return result
    .filter((g) => g.links.length)
    .map((g) => ({
      ...g,
      links: g.links.map((x) =>
        x.href === "/settings/" ? { ...x, href: "/settings" } : x,
      ),
    }));
}
export function findSetting(
  groups: SettingsSection[],
  path: string,
  tab: string | null,
) {
  const links = groups.flatMap((g) => g.links);
  return (
    links.find(
      (l) => l.href === path + "?aba=" + (tab === "mcp" ? "api" : tab),
    ) ??
    links.find((l) => l.href === path) ??
    links
      .filter((l) => l.href !== "/settings" && path.startsWith(l.href + "/"))
      .sort((a, b) => b.href.length - a.href.length)[0]
  );
}
export function filterSettings(groups: SettingsSection[], q: string) {
  const fold = (v: string) =>
    v
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const aliases: Record<string, string> = {
    branding: "logo login marca portal cores",
    "team?aba=perfis": "modelos suporte gestor administrador acesso permissões equipe usuários",
    team: "acesso convite cadastrar usuário equipe membros",
    appearance: "tema fonte densidade",
    apps: "instalar QR aparelhos dispositivos sessões celular Android iOS iPhone macOS Windows PWA",
    alerts: "som avisos grupos",
    company: "cnpj endereço",
    security: "sessões senha",
    modules: "ativar desativar",
    zernio: "redes sociais tiktok messenger",
    wame: "whatsapp oficial instagram direct messenger telegram bot webhook instância",
    sla: "tempo de resposta",
    calendar: "agenda expediente",
    fields: "cadastro",
    ai: "transcrição modelos áudio",
  };
  return groups
    .map((g) => ({
      ...g,
      links: g.links.filter((l) =>
        fold(
          [g.title, l.label, l.label === "Moeda da empresa" ? "moeda" : aliases[l.href.split("/").pop()!]].join(" "),
        ).includes(fold(q.trim())),
      ),
    }))
    .filter((g) => g.links.length);
}
