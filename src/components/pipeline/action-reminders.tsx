"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";

type Reminder = { id: string; version: number; contact: string; action: string; due: string };
const endpoint = "/api/pipeline/action-reminders";
export function ActionReminders() {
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
  const first = items[0];
  if (!first) return null;
  async function dismiss(reminder: Reminder) {
    const res = await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: reminder.id, version: reminder.version }) }).catch(() => null);
    if (res?.ok) window.dispatchEvent(new Event("action-reminders-changed"));
  }
  return <aside role="status" className="flex items-center gap-3 rounded-lg border bg-card px-4 py-2 text-sm">
    <Bell className="h-4 w-4 shrink-0 text-brand-text" aria-hidden />
    <Link href={`/pipeline?oferta=${encodeURIComponent(first.id)}`} className="min-w-0 flex-1 hover:underline">
      <strong>{first.contact}</strong> · {first.action} · Prazo {new Date(first.due).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}
    </Link>
    {items.length>1 && <span className="text-xs text-text-2">+{items.length-1}</span>}
    <button type="button" onClick={()=>void dismiss(first)} aria-label="Dispensar lembrete" className="rounded-md p-2 hover:bg-accent"><X className="h-4 w-4" /></button>
  </aside>;
}
