"use client";

import {
  Instagram,
  Messenger,
  WhatsApp,
  TikTok,
} from "@/components/channel-icons";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Activity,
  Coins,
  Cake,
  Bot,
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  Layers3,
  Mail,
  Megaphone,
  MessagesSquare,
  Network,
  Palette,
  PanelsTopLeft,
  Smartphone,
  Plug,
  SlidersHorizontal,
  UsersRound,
  Zap,
  type LucideIcon,
} from "lucide-react";
import styles from "./settings-shell.module.css";
import {
  centerSections,
  filterSettings,
  findSetting,
  type MenuOptions,
} from "@/lib/settings-navigation";
import { useState, useRef, useEffect } from "react";
import {
  LayoutGrid,
  ChartColumn,
  Building2,
  Headset,
  BriefcaseBusiness,
  Workflow,
  Settings,
  Search,
  ChevronUp,
  CalendarDays,
  Timer,
  Bell,
  Target,
  ShieldCheck,
  History,
  Database,
  Lock,
  ListPlus,
  LayoutDashboard,
} from "lucide-react";

const icons: Record<string, LucideIcon> = {
  settings: LayoutDashboard,
  company: Building2,
  calendar: CalendarDays,
  sla: Timer,
  alerts: Bell,
  fields: ListPlus,
  sources: Target,
  departments: Network,
  permissions: ShieldCheck,
  security: Lock,
  usage: ChartColumn,
  followup: Workflow,
  rules: Workflow,
  data: Database,
  audit: History,
  channels: Activity,
  whatsapp: WhatsApp,
  uazapi: WhatsApp,
  wame: MessagesSquare,
  instagram: Instagram,
  messenger: Messenger,
  tiktok: TikTok,
  zernio: Plug,
  ai: Bot,
  branding: Palette,
  appearance: PanelsTopLeft,
  apps: Smartphone,
  templates: FileText,
  "quick-replies": Zap,
  team: UsersRound,
  modules: Layers3,
  funnels: Network,
  ads: Megaphone,
  api: Code2,
  smtp: Mail,
  birthdays: Cake,
};

const groupIcons: Record<string, LucideIcon> = {
  Geral: LayoutGrid,
  Canais: MessagesSquare,
  "Inteligência artificial": Bot,
  Atendimento: Headset,
  Comercial: BriefcaseBusiness,
  Comunicação: Mail,
  "Equipe e acesso": UsersRound,
  Automações: Workflow,
  Integrações: Plug,
  Sistema: Settings,
};
export function SettingsNav(props: MenuOptions) {
  const path = usePathname(),
    tab = useSearchParams().get("aba");
  const groups = centerSections(props),
    current = findSetting(groups, path, tab);
  const active =
    groups.find((g) => g.links.includes(current!))?.title ?? "Geral";
  return (
    <Navigation
      key={path + "-" + tab}
      calendarPage={path === "/settings/modules/calendar"}
      initial={active}
      managedBrand={props.managedBrand}
      groups={groups}
      current={current}
    />
  );
}
function Navigation({
  calendarPage,
  initial,
  managedBrand,
  groups,
  current,
}: {
  calendarPage: boolean;
  initial: string;
  managedBrand?: boolean;
  groups: ReturnType<typeof centerSections>;
  current?: { href: string; label: string };
}) {
  const [open, setOpen] = useState(initial),
    [q, search] = useState(""),
    [mobile, show] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    nav = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!calendarPage || !mobile) return;
    const closeOutside = (e: Event) => {
      if (e.target instanceof Node && !nav.current?.contains(e.target)) show(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [calendarPage, mobile]);
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && nav.current)
      nav.current.scrollTop = Math.max(
        0,
        el.offsetTop - nav.current.clientHeight + 120,
      );
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        show(false);
        search("");
      }
      if (
        e.key === "/" &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !(e.target as HTMLElement)?.closest(
          "input,textarea,select,[contenteditable],dialog",
        )
      ) {
        e.preventDefault();
        show(true);
        requestAnimationFrame(() => input.current?.focus());
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);
  const matches = filterSettings(groups, q);
  return (
    <nav ref={nav} aria-label="Configurações" className={styles.nav}>
      <button
        className={styles.mobileToggle}
        aria-expanded={mobile}
        onClick={() => show(!mobile)}
      >
        <SlidersHorizontal size={17} />
        {calendarPage ? <>
          Configurações <ChevronRight size={13} aria-hidden />
          {initial} <ChevronRight size={13} aria-hidden /><strong>Agenda</strong>
        </> : current?.label ?? "Seções"}
        <ChevronDown size={16} className="ml-auto" />
      </button>
      {calendarPage && <Link className={styles.moduleLink} href="/settings/modules">
        <Layers3 size={15} aria-hidden />Módulos
      </Link>}
      <div className={styles.tree} data-visible={mobile}>
        <label className={styles.search}>
          <Search size={17} />
          <input
            ref={input}
            type="search"
            aria-label="Buscar configuração"
            placeholder="Buscar configuração"
            value={q}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter")
                nav.current?.querySelector<HTMLAnchorElement>("[data-settings-result]")?.click();
            }}
          />
          <kbd>/</kbd>
        </label>
        {calendarPage && !q && <Link className={styles.link} href="/onboarding">
          <ListPlus size={16} aria-hidden />Guia de início
        </Link>}
        {matches.map((g) => {
          const Icon = groupIcons[g.title] ?? Settings;
          const visible = !!q || open === g.title;
          return (
            <div key={g.title}>
              <button
                className={styles.category}
                aria-expanded={visible}
                onClick={() => {
                  search("");
                  setOpen(!q && visible ? "" : g.title);
                }}
              >
                <Icon size={17} />
                {g.title}
                {visible ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
              {visible && (
                <div className={styles.children}>
                  {g.links.map((l) => {
                    const Icon = managedBrand && l.href === "/settings/branding" ? Coins :
                      icons[l.href.split("?")[0]!.split("/").pop()!] ??
                      Settings;
                    return (
                      <Link
                        key={l.href}
                        data-settings-result=""
                        href={l.href}
                        className={styles.link}
                        aria-current={
                          current?.href === l.href ? "page" : undefined
                        }
                        onClick={() => show(false)}
                      >
                        <Icon size={16} />
                        {l.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        {!matches.length && (
          <p className="text-sm text-text-2">
            Nenhuma configuração encontrada.
          </p>
        )}
      </div>
    </nav>
  );
}
