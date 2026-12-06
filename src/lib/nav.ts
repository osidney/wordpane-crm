import {
  ListTodo, Radar, Megaphone,CalendarDays,
  FileSignature,
  ReceiptText,
  ChartColumn,
  CalendarCheck,
  FlaskConical,
  Inbox, Mail,
  Kanban,
  ListChecks,
  Settings,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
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
  items: NavItem[];
};

/** La única entrada que va abajo, separada del resto. */
export const SETTINGS_ITEM: NavItem = {
  href: "/settings",
  label: "Configurações",
  icon: Settings,
};

/**
 * Grupos de la barra lateral, en el orden en que se leen: lo que se atiende
 * cada día, lo que configura al agente y, al final, cómo va el negocio.
 */
export function appNavGroups({
  mailbox=false,
  proposals=false,
  tasks=false,
  prospecting=false,
  campaigns=false,
  recurring = false,
  agenda = false,
  role,
  delegated = false,
}: {
  /** 015 — "Agendamentos" solo existe si esta instancia encendió la agenda. */
  mailbox?:boolean;
  proposals?:boolean;
  tasks?:boolean;
  prospecting?:boolean;
  campaigns?:boolean;
  recurring?: boolean;
  agenda?: boolean;
  /** #86 — La guía de inicio solo para quien puede configurar. */
  role?: string | null;
  delegated?: boolean;
}): NavGroup[] {
  const trabajo: NavItem[] = [
    { href: "/meu-dia", label: "Meu dia", icon: CalendarCheck },
    { href: "/inbox", label: "Caixa de entrada", icon: Inbox, badge: true },
    { href: "/pipeline", label: "Pipeline", icon: Kanban },
    { href: "/contacts", label: "Contatos", icon: Users },
  ];
  if (agenda) trabajo.splice(3, 0, { href: "/agenda", label: "Agenda", icon: CalendarDays });

  if (proposals) trabajo.push({ href: "/propostas", label: "Propostas", icon: FileSignature });
  if (prospecting) trabajo.splice(2, 0, { href: "/prospeccao", label: "Prospecção", icon: Radar });
  if(campaigns && (delegated || canConfigure(role)))trabajo.push({href:"/campanhas",label:"Campanhas",icon:Megaphone});


  if (tasks) trabajo.splice(2, 0, { href: "/tarefas", label: "Tarefas", icon: ListTodo });
  if (mailbox) trabajo.splice(2, 0, { href: "/emails", label: "Caixa de e-mail", icon: Mail });
  const agente: NavItem[] = [];
  // Un miembro del equipo no puede hacer ninguno de los pasos de la guía.
  if (canConfigure(role)) {
    agente.push({ href: "/onboarding", label: "Guia de início", icon: ListChecks });
  }
  agente.push(
    { href: "/agent", label: "Agente", icon: Sparkles },
    { href: "/lab", label: "Laboratório", icon: FlaskConical }
  );

  return [
    { title: "Trabalho", items: trabajo },
    { title: "Agente", items: agente },
    // 019 — Se mide al final: primero se atiende y se organiza.
    { items: [...(recurring && (delegated || canConfigure(role)) ? [{href:"/recorrencias",label:"Financeiro",icon:ReceiptText}] : []), { href: "/results", label: "Resultados", icon: ChartColumn }] },
  ];
}

export const CUSTOM_MENU = "@menu-personalizado";
export const MENU_SEPARATOR = "@separador";
export const MAX_MENU_SEPARATORS = 24;

export function menuOrderEntries(groups: NavGroup[]): string[] {
  return groups.flatMap(({ items }, index) => [
    ...(index > 0 ? [MENU_SEPARATOR] : []),
    ...items.map((item) => item.href),
  ]);
}

export function orderNavGroups(defaults: NavGroup[], menuOrder: string[]): NavGroup[] {
  if (menuOrder.length === 0) return defaults;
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
  instagram = false,
  messenger = false,
  tiktok = false,
  zernio = false,
  uazapi = false,
  modules = false,
  api = false,
  smtp = false,
}: {
  /** 016 — "Anúncios" existe solo con la bandera ATRIBUCION. */
  atribucion?: boolean;
  /** 023 — "Instagram" solo si el canal está encendido con CHANNELS. */
  instagram?: boolean;
  /** 017 — "Messenger", igual. */
  messenger?: boolean;
  /** 022 — "TikTok", igual: solo con el canal en CHANNELS. */
  tiktok?: boolean;
  /** 069 — "API" solo con `API_V1=on` y para quien configura. */
  zernio?: boolean;
  uazapi?: boolean;
  modules?: boolean;
  api?: boolean;
  smtp?: boolean;
}): SettingsSection[] {
  const canales: SettingsLink[] = [];
  // 023 — "Status" reúne todos los canales; con WhatsApp solo no aporta nada
  // que su pantalla no diga, así que no existe (ADR-001).
  if (instagram || messenger || tiktok) {
    canales.push({ href: "/settings/channels", label: "Status" });
  }
  canales.push({ href: "/settings/whatsapp", label: "WhatsApp" });
  if (uazapi) {
    canales.push({ href: "/settings/modules/uazapi", label: "WhatsApp Uazapi" });
  }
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
    negocio.push({href:"/settings/funnels",label:"Funis e conversões"});
  }
  if (atribucion) negocio.push({ href: "/settings/ads", label: "Anúncios" });
  // 069 — llaves de la API, el MCP y las apps conectadas (claude.ai, ChatGPT…).
  if (api) negocio.push({ href: "/settings/api", label: "API e MCP" });

  return [
    { title: "Canais", links: canales },
    { title: "Agente", links: agente },
    { title: "Negócio", links: negocio },
  ];
}

/** Activa si la ruta es la entrada o cuelga de ella (`/inbox/cv_123`). */
export function isNavActive(pathname: string, href: string): boolean {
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
