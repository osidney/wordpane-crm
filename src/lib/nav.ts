import { Landmark, GraduationCap, Package, ScrollText, FileCheck, Wheat, Utensils, Scale,
  BriefcaseBusiness, Scissors, PawPrint, Stethoscope, WandSparkles, ListTodo, Radar, Megaphone, CalendarDays, Dumbbell,
  FileSignature, PanelsTopLeft,
  ReceiptText,
  ChartColumn, TrendingUp, BrainCircuit,
  CalendarCheck,
  Inbox, Share2, Mail,
  Kanban, RotateCcw,
  ListChecks,
  Settings,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
import { verticalCatalog, verticalIds, type VerticalId } from "@/lib/verticals";
import { socialPath } from "./social-hub";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import { canConfigure } from "@/lib/auth/roles";

/**
 * #87 — El modelo del menú, separado del componente que lo pinta.
 *
 * Qué entradas existen lo deciden dos cosas que el nav de cliente no puede
 * leer solo: las banderas de la instancia (`AGENDA`, `CHANNELS`, `ATRIBUCION`,
 * que bajan por prop desde el servidor) y el rol de quien mira. Tenerlo aquí,
 * sin React, deja que una prueba unitaria afirme qué aparece y qué no sin
 * dibujar nada.
 */

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Muestra el contador de no leídos (solo la Bandeja). */
  badge?: boolean;
};

export type NavGroup = {
  /** Encabezado pequeño; sin él, el grupo es una entrada suelta. */
  title?: string;
  separated?: boolean;
  dividers?: string[];
  items: NavItem[];
};

/** La única entrada que va abajo, separada del resto. */
export const SETTINGS_ITEM: NavItem = {
  href: "/settings",
  label: "Configurações",
  icon: Settings,
};

type AppNavModule = "academy" | "intelligence" | "marketing" | "commerce" | "inter" | "fiscal" | VerticalId | "gym" | "tasks" | "followup" | "instagramAutomations" | "agenda" | "mailbox" | "prospecting" | "proposals" | "forms" | "emailMarketing" | "campaigns" | "recurring";
type AppNavOptions = Partial<Record<AppNavModule, boolean>> & { role?: string | null; delegated?: boolean };
type DefaultNavItem = NavItem & { module?: AppNavModule; configureOnly?: boolean; canDelegate?: boolean };

const verticalIcons = { agro: Wheat, projects: ListChecks, agency: BriefcaseBusiness, aesthetics: WandSparkles, barber: Scissors, petshop: PawPrint, clinic: Stethoscope, legal: Scale, food: Utensils };

const defaultNav: readonly (readonly DefaultNavItem[])[] = [
  [
    { href: "/meu-dia", label: "Meu dia", icon: CalendarCheck },
    { href: "/inbox", label: "Caixa de entrada", icon: Inbox, badge: true },
    { href: socialPath, label: "Redes sociais", icon: Share2, module: "marketing" },
    { href: instagramWorkspaceHref, label: "Redes sociais", icon: Share2, module: "instagramAutomations" },
    { href: "/tarefas", label: "Tarefas", icon: ListTodo, module: "tasks" },
    { href: "/agenda", label: "Agenda", icon: CalendarDays, module: "agenda" },
    { href: "/pipeline", label: "Funis de vendas", icon: Kanban },
    { href: "/follow-up", label: "Follow-up", icon: RotateCcw, module:"followup" },
    { href: "/contacts", label: "Contatos", icon: Users },
    { href: "/emails", label: "Caixa de e-mail", icon: Mail, module: "mailbox" },
    { href: "/prospeccao", label: "Prospecção", icon: Radar, module: "prospecting" },
    { href: "/servicos", label: "Serviços e planos", icon: Package, module:"commerce",configureOnly:true },
    { href: "/contratos", label: "Contratos", icon: ScrollText, module:"commerce",configureOnly:true },
    { href: "/propostas", label: "Propostas", icon: FileSignature, module: "proposals" },
    ...verticalIds.map(id => ({ href: verticalCatalog[id].path, label: verticalCatalog[id].name, icon: verticalIcons[id], module: id })),
    { href: "/academias", label: "Academias", icon: Dumbbell, module: "gym" },
    { href: "/campanhas", label: "Campanhas", icon: Megaphone, module: "campaigns", configureOnly: true, canDelegate: true },
    { href: "/email-marketing", label: "E-mail marketing", icon: Mail, module: "emailMarketing", configureOnly: true, canDelegate: true },
    { href: "/formularios", label: "Formulários", icon: PanelsTopLeft, module: "forms", configureOnly: true },
  ],
  [
    { href: "/recorrencias", label: "Financeiro", icon: ReceiptText, module: "recurring", configureOnly: true, canDelegate: true },
    { href: "/banco-inter", label: "Banco Inter", icon: Landmark, module: "inter", configureOnly: true, canDelegate: true },
    {href:"/notas-fiscais",label:"Notas fiscais",icon:FileCheck,module:"fiscal",configureOnly:true},
    { href: "/results", label: "Resultados", icon: ChartColumn },
    { href: "/cursos", label:"Cursos e treinamentos", icon: GraduationCap, module:"academy", configureOnly:true },
    { href: "/marketing", label: "Marketing", icon: TrendingUp, module: "marketing", configureOnly:true },
  ],
  [
    { href: "/onboarding", label: "Guia de início", icon: ListChecks, configureOnly: true },
    { href: "/inteligencia", label: "Inteligência", icon: BrainCircuit, module: "intelligence", configureOnly:true },
    { href: "/agent", label: "Agentes de IA", icon: Sparkles },
  ],
];

export const MENU_HREFS = defaultNav.flatMap(group => group.map(item => item.href));

export function appNavGroups(options: AppNavOptions): NavGroup[] {
  return defaultNav.map(group => ({
    items: group
      .filter(({ href, module, configureOnly, canDelegate }) =>
        (href !== socialPath || options.role === "owner") &&
        (href !== instagramWorkspaceHref || !options.marketing || options.role !== "owner") &&
        (!module || options[module]) &&
        (!configureOnly || canConfigure(options.role) || (canDelegate && options.delegated)),
      )
      .map(({ href, label, icon, badge }) => ({ href, label, icon, ...(badge ? { badge } : {}) })),
  })).filter(group => group.items.length > 0);
}

export const CUSTOM_MENU = "@menu-personalizado";
export const MENU_SEPARATOR = "@separador";
export const MAX_MENU_SEPARATORS = 24;
export const MENU_GROUP="@grupo:";
export const MAX_MENU_GROUPS=24;

export function validGroupName(label:string){
  return label.length<=36 && label===label.trim() && label.length>0 && !/[\p{Cc}\p{Cf}]/u.test(label);
}

export function menuOrderEntries(groups: NavGroup[]): string[] {
  return groups.flatMap(({ items }, index) => [
    ...(index > 0 ? [MENU_SEPARATOR] : []),
    ...items.map((item) => item.href),
  ]);
}

export function orderNavGroups(defaults: NavGroup[], menuOrder: string[]): NavGroup[] {
  if (menuOrder.length === 0) return defaults;
  const social = defaults.flatMap(g=>g.items).find(i=>i.href===socialPath || i.href===instagramWorkspaceHref);
  if (social) menuOrder = menuOrder.map(h => h===instagramWorkspaceHref || h===socialPath ? social.href : h);
  // Preserve a ordem personalizada e inclua a nova entrada ao lado de Campanhas.
  const campaignsIndex = menuOrder.indexOf("/campanhas");
  if (campaignsIndex >= 0 && !menuOrder.includes("/formularios")) {
    menuOrder = [...menuOrder];
    menuOrder.splice(campaignsIndex + 1, 0, "/formularios");
  }
  if(menuOrder[0]===CUSTOM_MENU && menuOrder[1]?.startsWith(MENU_GROUP)){
    const remaining=new Map(defaults.flatMap(g=>g.items.map(item=>[item.href,item] as const)));
    const result:NavGroup[]=[];
    let current:NavGroup|undefined;
    let divide=false;
    for(const entry of menuOrder.slice(1)){
      if(entry===MENU_SEPARATOR){divide=true;continue}
      if(entry.startsWith(MENU_GROUP)){
        current={title:entry.slice(MENU_GROUP.length),items:[],dividers:[],separated:divide};
        result.push(current);
        divide=false;
        continue;
      }
      const item=remaining.get(entry);
      if(item&&current){
        if(divide)current.dividers!.push(entry);
        current.items.push(item);
        remaining.delete(entry);
        divide=false;
      }
    }
    if(remaining.size)result.push({items:[...remaining.values()]});
    return result;
  }
  if (menuOrder[0] === CUSTOM_MENU) {
    const remaining = new Map(defaults.flatMap(({ items }) => items.map((item) => [item.href, item])));
    const groups: NavGroup[] = [{ items: [] }];
    let current = groups[0]!;
    for (const entry of menuOrder.slice(1)) {
      if (entry === MENU_SEPARATOR) {
        current = { items: [] };
        groups.push(current);
      } else {
        const item = remaining.get(entry);
        if (item) {
          current.items.push(item);
          remaining.delete(entry);
        }
      }
    }
    current.items.push(...remaining.values());
    return groups;
  }
  const rank = new Map(menuOrder.map((href, i) => [href, i]));
  const metaByHref = new Map<string, { idx: number; title?: string }>();
  for (const [idx, group] of defaults.entries()) {
    for (const item of group.items) {
      metaByHref.set(item.href, { idx, title: group.title });
    }
  }
  const sorted = defaults
    .flatMap((group) => group.items)
    .sort((a, b) => (rank.get(a.href) ?? Infinity) - (rank.get(b.href) ?? Infinity));

  const runs: { idx: number; title?: string; items: NavItem[] }[] = [];
  const seenTitles = new Set<string>();
  for (const item of sorted) {
    const meta = metaByHref.get(item.href) ?? { idx: -1, title: undefined };
    const last = runs[runs.length - 1];
    if (last && last.idx === meta.idx) {
      last.items.push(item);
    } else {
      const title = meta.title && !seenTitles.has(meta.title) ? meta.title : undefined;
      if (meta.title) seenTitles.add(meta.title);
      runs.push({ idx: meta.idx, title, items: [item] });
    }
  }
  return runs.map(({ title, items }) => ({ title, items }));
}

export type SettingsLink = { href: string; label: string };

export type SettingsSection = {
  title: string;
  links: SettingsLink[];
};

/**
 * Ajustes en tres secciones: por dónde entran los mensajes, qué hace el agente
 * con ellos y lo que es del negocio. Una pestaña por canal no escala; una
 * sección por canal, sí: cada canal nuevo cae en "Canais" sin tocar el resto.
 *
 * Instagram no tiene pantalla propia todavía: sus credenciales se guardan
 * por API (`/api/settings/instagram`). Cuando la tenga, va aquí tras
 * `CHANNELS`, igual que Messenger.
 */
export function settingsSections({
  atribucion = false,
  socialStatus = false,
  instagram = false,
  messenger = false,
  tiktok = false,
  zernio = false,
  wame = false,
  uazapi = false,
  modules = false,
  api = false,
  smtp = false,
  birthdays = false,
}: {
  /** 016 — "Anúncios" existe solo con la bandera ATRIBUCION. */
  atribucion?: boolean;
  /** 023 — "Instagram" solo si el canal está encendido con CHANNELS. */
  socialStatus?: boolean;
  instagram?: boolean;
  /** 017 — "Messenger", igual. */
  messenger?: boolean;
  /** 022 — "TikTok", igual: solo con el canal en CHANNELS. */
  tiktok?: boolean;
  zernio?: boolean;
  wame?: boolean;
  uazapi?: boolean;
  modules?: boolean;
  /** A central de integrações está disponível para administradores sem a API v1. */
  api?: boolean;
  smtp?: boolean;
  birthdays?: boolean;
}): SettingsSection[] {
  const canales: SettingsLink[] = [];
  // Uma instância WAME pode reunir vários canais sem os conectores nativos.
  if (wame || socialStatus || instagram || messenger || tiktok) {
    canales.push({ href: "/settings/channels", label: "Status" });
  }
  canales.push({ href: "/settings/whatsapp", label: "WhatsApp oficial" });
  if (uazapi) {
    canales.push({ href: "/settings/modules/uazapi", label: "WhatsApp Uazapi" });
  }
  if (wame) canales.push({ href: "/settings/wame", label: "WAME" });
  if (instagram) canales.push({ href: "/settings/instagram", label: "Instagram" });
  if (messenger) canales.push({ href: "/settings/messenger", label: "Messenger" });
  if (tiktok) canales.push({ href: "/settings/tiktok", label: "TikTok" });

  if (zernio) canales.push({ href: "/settings/zernio", label: "Zernio" });

  // #85 — el proveedor de IA se configura aquí; el entorno queda de respaldo.

  const agente: SettingsLink[] = [{ href: "/settings/ai", label: "IA" }];


  const negocio: SettingsLink[] = [
    { href: "/settings/branding", label: "Marca" },
    // 062 — Tema, letra, tamaño y densidad (cada quien la suya).
    { href: "/settings/appearance", label: "Aparência" },
    { href: "/settings/templates", label: "Modelos" },
    // 049 — lo que el equipo inserta con «/atajo» en la Bandeja.
    { href: "/settings/quick-replies", label: "Respostas rápidas" },
    { href: "/settings/team", label: "Equipe" },
  ];
  if (smtp) negocio.push({ href: "/settings/smtp", label: "E-mails do CRM" });
  if (modules) {
    negocio.unshift({href:"/settings/modules",label:"Módulos"});
    negocio.push({href:"/settings/funnels",label:"Funis de vendas e conversões"});
  }
  if (atribucion) negocio.push({ href: "/settings/ads", label: "Anúncios" });
  // La central reúne conexiones, IA y acceso de aplicaciones externas.
  if (api) negocio.push({ href: "/settings/api", label: "Integrações e IA" });

  return [
    { title: "Canais", links: canales },
    { title: "Agente", links: agente },
    { title: "Negócio", links: negocio },
    ...(birthdays ? [{ title: "Automações", links: [{ href: "/settings/birthdays", label: "Aniversários" }] }] : []),
  ];
}

/** Activa si la ruta es la entrada o cuelga de ella (`/inbox/cv_123`). */
export function isNavActive(pathname: string, href: string): boolean {
  if (href === socialPath && pathname === instagramWorkspaceHref) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * En Ajustes puede haber un atalho más específico que cuelga de otro enlace
 * (`/settings/modules/uazapi` frente a `/settings/modules`): gana el prefijo
 * más largo.
 */
export function activeSettingsLink(
  sections: SettingsSection[],
  pathname: string,
): SettingsLink | undefined {
  return sections
    .flatMap((section) => section.links)
    .filter((link) => isNavActive(pathname, link.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
