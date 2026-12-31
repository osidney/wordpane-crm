"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Bell,
  Ellipsis,
  FileCheck2,
  Landmark,
  LayoutDashboard,
  Link2,
  ReceiptText,
  RefreshCw,
  Repeat2,
  Settings2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import styles from "./finance.module.css";

const tabs = {
  inicio: [
    "Visão geral",
    "Resumo",
    LayoutDashboard,
    "/recorrencias",
    "Acompanhe os recebimentos e os próximos vencimentos.",
  ],
  cobrancas: [
    "Cobranças",
    "Cobranças",
    ReceiptText,
    "/recorrencias?aba=cobrancas",
    "Consulte faturas e a origem de cada cobrança.",
  ],
  assinaturas: [
    "Assinaturas",
    "Assinaturas",
    Repeat2,
    "/recorrencias?aba=assinaturas",
    "Acompanhe os serviços recorrentes de cada cliente.",
  ],
  notas: [
    "Notas fiscais",
    "Notas",
    FileCheck2,
    "/notas-fiscais",
    "Emita e acompanhe as notas fiscais de serviço.",
  ],
  lembretes: [
    "Lembretes",
    "Lembretes",
    Bell,
    "/recorrencias?aba=lembretes",
    "Organize os avisos de vencimento pelo WhatsApp.",
  ],
} as const;
export type FinanceTab = keyof typeof tabs;
export type DashboardTab = Exclude<FinanceTab, "notas"> | "vinculos";
export type FinanceAccess = { inter?: boolean; fiscal: boolean; reminders: boolean; canWrite: boolean };

export function FinanceHeader({
  active,
  finance = true,
  inter = false,
  fiscal,
  reminders,
  canWrite,
  actions,
  onRefresh,
  refreshing,
  environment,
}: FinanceAccess & {
  active: FinanceTab;
  finance?: boolean;
  actions?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  environment?: string;
}) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menu.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const links = finance
    ? (Object.keys(tabs) as FinanceTab[]).filter((tab) =>
        tab === "notas" ? fiscal : tab === "lembretes" ? reminders : true,
      )
    : [];
  return (
    <div className={styles.heading}>
      <PageHeader
        title={finance ? "Financeiro" : "Notas fiscais"}
        description={
          <>
            {tabs[active][4]}
            {environment && <span className={styles.context}>{environment}</span>}
          </>
        }
        actions={
          <>
            {((finance && canWrite) || fiscal || onRefresh) && (
              <div ref={menu} className={styles.options}>
                <Button
                  type="button"
                  variant="outline"
                  aria-label="Mais opções"
                  aria-expanded={open}
                  onClick={() => setOpen(!open)}
                >
                  <Ellipsis size={17} aria-hidden />
                  <span className={styles.desktop}>Mais</span>
                </Button>
                {open && (
                  <div className={styles.popover} onClick={() => setOpen(false)}>
                    {inter && (
                      <Link href="/banco-inter"><Landmark />Banco Inter Empresas</Link>
                    )}
                    {finance && canWrite && (
                      <Link href="/recorrencias?aba=vinculos">
                        <Link2 />
                        Vínculos do Asaas
                      </Link>
                    )}
                    {fiscal && (
                      <Link href="/notas-fiscais?acao=configurar">
                        <Settings2 />
                        Configuração fiscal
                      </Link>
                    )}
                    {reminders && (
                      <Link href="/settings/modules/asaas">
                        <Settings2 />
                        Configurar Asaas
                      </Link>
                    )}
                    {onRefresh && (
                      <button type="button" disabled={refreshing} onClick={onRefresh}>
                        <RefreshCw />
                        Atualizar dados
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {actions}
          </>
        }
      />
      {links.length > 0 && (
        <nav className={styles.tabs} aria-label="Visões do financeiro">
          {links.map((tab) => {
            const [name, short, Icon, href] = tabs[tab];
            return (
              <Link
                key={tab}
                href={href}
                aria-label={name}
                aria-current={active === tab ? "page" : undefined}
              >
                <Icon size={16} aria-hidden />
                <span className={styles.desktop}>{name}</span>
                <span className={styles.mobile}>{short}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
