"use client";
import { floatingNoticeClass } from "@/components/floating-notice";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Bell, X } from "lucide-react";

type Reminder = { kind?:"task"|"mention"|"crmMention"|"followup"|"entry"|"review"; href?:string; taskId?:string; id: string; version: number; contact: string; action: string; due: string };
export const reminderHref = (item: Reminder) => item.href ?? (item.kind
  ? "/tarefas/" + encodeURIComponent(item.taskId ?? item.id)
  : "/pipeline?oferta=" + encodeURIComponent(item.id));
export const isMentionReminder = (item: Reminder) => item.kind === "mention" || item.kind === "crmMention";
export const isArrival = (item: Reminder) => item.kind === "entry" || item.kind === "review";
export const reminderTime = (item: Reminder) => isArrival(item) ? "Entrada" : isMentionReminder(item) ? "Menção" : "Prazo";
const endpoint = "/api/pipeline/action-reminders";
const RemindersContext = createContext<Reminder[]>([]);
export function useActionReminders() {
  return useContext(RemindersContext);
}
export function RemindersProvider({children}: {children: ReactNode}) {
  const [items, setItems] = useState<Reminder[]>([]);
  useEffect(() => {
    let controller: AbortController;
    async function refresh() {
      controller?.abort();
      controller = new AbortController();
      try {
        const res = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (res.ok) setItems(await res.json());
        else setItems([]);
      } catch { /* Retry on the next refresh. */ }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("action-reminders-changed", refresh);
    return () => {
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("action-reminders-changed", refresh);
    };
  }, []);
  return <RemindersContext.Provider value={items}>{children}</RemindersContext.Provider>;
}
export async function dismissReminder(reminder: Reminder) {
  const res = await fetch(endpoint, { method: "PATCH", keepalive:true, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: reminder.kind, id: reminder.id, version: reminder.version }) }).catch(() => null);
  if (res?.ok) window.dispatchEvent(new Event("action-reminders-changed"));
}
export function ActionReminders() {
  const items = useActionReminders();
  const first = items.find(isArrival) ?? items.find(isMentionReminder) ?? items[0];
  if (!first) return null;
  return <aside aria-label="Lembrete de ação" className={floatingNoticeClass}>
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-brand-tint text-brand-text">
        <Bell className="h-4 w-4" aria-hidden />
      </span>
      <div role="status" className="min-w-0 flex-1 break-words">
        <p className="text-[14px] font-semibold leading-snug">{first.action}</p>
        <p className="mt-1 text-[12.5px] text-text-2">{first.contact}</p>
        <p className="text-[12.5px] text-text-2">{reminderTime(first)} · {new Date(first.due).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</p>
      </div>
      <button type="button" onClick={()=>void dismissReminder(first)} aria-label="Dispensar lembrete" className="shrink-0 rounded-md p-1 text-text-3 hover:bg-accent hover:text-foreground">
        <X className="h-4 w-4" />
      </button>
    </div>
    <div className="mt-3 flex items-center justify-between gap-2">
      <Link onClick={()=>{if(isMentionReminder(first) || isArrival(first)) void dismissReminder(first);}} href={reminderHref(first)} className="rounded-md bg-brand px-3 py-1.5 text-[13px] font-semibold text-brand-fg hover:bg-brand-hover">{first.kind==="review"?"Revisar vínculo":first.kind==="entry"?"Abrir negociação":first.kind==="crmMention"?"Abrir menção":first.kind==="followup"?"Abrir follow-up":first.kind?"Abrir tarefa":"Abrir oferta"}</Link>
      {items.length>1 && <span className="text-xs text-text-3">+{items.length-1} na fila</span>}
    </div>
  </aside>;
}
