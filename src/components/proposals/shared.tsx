"use client";
import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { statuses, type Summary } from "@/lib/proposals";
import s from "./proposals.module.css";
export function Status({
  status,
  expired,
}: {
  status: Summary["status"];
  expired: boolean;
}) {
  return (
    <span
      className={s.badge}
      data-tone={expired && status === "published" ? "expired" : status}
    >
      {expired && status === "published"
        ? "Validade encerrada"
        : statuses[status]}
    </span>
  );
}
export function PageHead({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <header className={`${s.hero} crm-brand-band crm-light-heading`}>
      <div className={s.headTitle}>
        <span className={`${s.icon} crm-band-icon`} aria-hidden>
          <FileText size={20} />
        </span>
        <div>
          <h1>{title}</h1>
          {subtitle && <p className="crm-band-muted">{subtitle}</p>}
        </div>
      </div>
      {children && <div className={`${s.actions} crm-band-actions`}>{children}</div>}
    </header>
  );
}
export async function write<T>(
  url: string,
  method: string,
  data?: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  if (!res.ok) {
    let message = "Não foi possível concluir.";
    try {
      message = (await res.json()).error?.message || message;
    } catch {}
    throw new Error(message);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}
