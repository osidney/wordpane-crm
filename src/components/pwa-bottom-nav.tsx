"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { isNavActive, type NavGroup } from "@/lib/nav";
import { pwaShortcuts } from "@/lib/pwa-shortcuts";
import { cn } from "@/lib/utils";
import styles from "./pwa-bottom-nav.module.css";

const mobile = "(max-width: 767px)";
const standalone = "(display-mode: standalone)";
function subscribe(update: () => void) {
  const queries = [mobile, standalone].map(query => window.matchMedia(query));
  queries.forEach(query => query.addEventListener("change", update));
  return () => queries.forEach(query => query.removeEventListener("change", update));
}
function inMobileApp() {
  return window.matchMedia(mobile).matches && (window.matchMedia(standalone).matches ||
    !!(navigator as Navigator & { standalone?: boolean }).standalone);
}
const labels: Record<string, string> = {
  "/inbox": "Entrada", "/pipeline": "Funis", "/emails": "E-mail",
  "/agent": "Agentes", "/onboarding": "Guia",
};
const itemClass = "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold leading-tight";

export function PwaBottomNav({ groups, pathname, unread, onOpen }: {
  groups: NavGroup[];
  pathname: string;
  unread: number;
  onOpen: () => void;
}) {
  const visible = useSyncExternalStore(subscribe, inMobileApp, () => false);
  if (!visible) return null;
  const shortcuts = pwaShortcuts(groups);
  return (
    <nav aria-label="Atalhos do CRM" className={cn(styles.bar, "flex gap-1 border-t bg-background text-text-2")}>
      {shortcuts.map(({ href, label, icon: Icon, badge }) => {
        const active = isNavActive(pathname, href);
        return (
          <Link key={href} href={href} aria-label={label} aria-current={active ? "page" : undefined}
            aria-description={badge && unread > 0 ? `${unread} ${unread === 1 ? "mensagem não lida" : "mensagens não lidas"}` : undefined}
            className={cn(itemClass, active && "bg-brand-tint text-brand-text")}>
            <span className="relative" aria-hidden="true">
              <Icon size={20} />
              {badge && unread > 0 && (
                <span className="absolute -right-3 -top-1 rounded-full bg-brand px-1 text-[10px] leading-4 text-brand-fg">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </span>
            <span className="max-w-full truncate">{labels[href] ?? label}</span>
          </Link>
        );
      })}
      <button type="button" onClick={onOpen} className={cn(itemClass, !shortcuts.some(item => isNavActive(pathname, item.href)) && "text-brand-text")}>
        <Menu size={20} aria-hidden="true" />Mais
      </button>
    </nav>
  );
}
