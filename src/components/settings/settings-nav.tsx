"use client";

import { Instagram, Messenger, WhatsApp, TikTok } from "@/components/channel-icons";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Cake,
  Bot,
  ChevronDown,
  Code2,
  FileText,
  Layers3,
  Mail,
  Megaphone,
  MessagesSquare,
  Network,
  Palette,
  PanelsTopLeft,
  Plug,
  SlidersHorizontal,
  UsersRound,
  Zap,
  type LucideIcon,
} from "lucide-react";
import styles from "./settings-shell.module.css";
import { activeSettingsLink, settingsSections } from "@/lib/nav";

const icons: Record<string, LucideIcon> = {
  channels: Activity,
  whatsapp: WhatsApp,
  uazapi: WhatsApp,
  instagram: Instagram,
  messenger: Messenger,
  tiktok: TikTok,
  zernio: Plug,
  ai: Bot,
  branding: Palette,
  appearance: PanelsTopLeft,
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

export function SettingsNav({
  atribucion = false,
  socialStatus = false,
  instagram = false,
  messenger = false,
  tiktok = false,
  zernio = false,
  uazapi = false,
  modules = false,
  api = false,
  smtp = false,
  birthdays = false,
}: {
  atribucion?: boolean;
  socialStatus?: boolean;
  instagram?: boolean;
  messenger?: boolean;
  tiktok?: boolean;
  zernio?: boolean;
  uazapi?: boolean;
  modules?: boolean;
  api?: boolean;
  smtp?: boolean;
  birthdays?: boolean;
}) {
  const pathname = usePathname();
  const sections = settingsSections({
    socialStatus,
    atribucion,
    instagram,
    messenger,
    tiktok,
    zernio,
    uazapi,
    modules,
    api,
    smtp,
    birthdays,
  });
  const router = useRouter();
  const current = activeSettingsLink(sections, pathname);

  return (
    <nav aria-label="Configurações" className={styles.nav}>
      <label className={styles.mobilePicker}>
        <SlidersHorizontal size={18} aria-hidden />
        <span className="sr-only">Seção de configurações</span>
        <select value={current?.href ?? ""} onChange={(event) => router.push(event.target.value)}>
          {!current && (
            <option disabled value="">
              {(
                {
                  "/settings/instagram": "Instagram",
                  "/settings/messenger": "Messenger",
                  "/settings/tiktok": "TikTok",
                } as Record<string, string>
              )[pathname] ?? "Escolher seção"}
            </option>
          )}
          {sections.map((section) => (
            <optgroup key={section.title} label={section.title}>
              {section.links.map((link) => (
                <option key={link.href} value={link.href}>
                  {link.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden />
      </label>
      <div className={styles.groups}>
        {sections.map((section) => (
          <div key={section.title} className={styles.group}>
            <p className={styles.groupLabel}>{section.title}</p>
            {section.links.map((link) => {
              const Icon = icons[link.href.split("/").at(-1) ?? ""] ?? MessagesSquare;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={current?.href === link.href ? "page" : undefined}
                  className={styles.link}
                >
                  <Icon size={16} aria-hidden />
                  {link.label}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}
