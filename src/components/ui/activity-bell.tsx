"use client";

import { Bell, ChevronRight, Clock3, Inbox } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { CrmDialog } from "./crm-dialog";
import { useEsperas } from "@/components/esperando/estado";
import { UMBRAL_AVISO_MIN, textoMinutos } from "@/lib/esperando";
import { urlDeConversacion } from "@/lib/avisos-sistema";
import {
  dismissReminder, isArrival, isMentionReminder, reminderHref, reminderTime, useActionReminders,
} from "@/components/pipeline/action-reminders";

/** Uses the same permission-filtered feeds as Meu dia. No extra polling. */
export function ActivityBell() {
  const [open, setOpen] = useState(false);
  const reminders = useActionReminders();
  const waiting = (useEsperas() ?? []).filter(w => w.minutos >= UMBRAL_AVISO_MIN);
  const count = reminders.length + waiting.length;
  return <>
    <button type="button" title="Notificações" aria-haspopup="dialog"
      aria-label={count ? `Notificações (${count})` : "Notificações"}
      className="wp-notification-button" onClick={() => setOpen(true)}>
      <Bell size={17} strokeWidth={1.8} aria-hidden />
      {count > 0 && <span aria-hidden />}
    </button>
    {open && <CrmDialog title="Notificações" icon={Bell} compact onClose={() => setOpen(false)}>
      {!count && <p className="py-6 text-center text-sm text-text-2">Nenhum lembrete ou atendimento pendente.</p>}
      <ul className="divide-y text-sm">
        {reminders.map(item => <li key={"reminder-" + item.id}>
          <Link href={reminderHref(item)} className="wp-notification-row" onClick={() => {
            if (isMentionReminder(item) || isArrival(item)) void dismissReminder(item);
            setOpen(false);
          }}>
            <Clock3 size={17} aria-hidden />
            <span>{item.action}<small>{item.contact} · {reminderTime(item)} · {new Date(item.due).toLocaleString("pt-BR", { dateStyle:"short", timeStyle:"short" })}</small></span>
            <ChevronRight size={16} aria-hidden />
          </Link>
        </li>)}
        {waiting.map(item => <li key={"wait-" + item.id}>
          <Link className="wp-notification-row" href={urlDeConversacion(item.id) + "&vista=esperando"} onClick={() => setOpen(false)}>
            <Inbox size={17} aria-hidden />
            <span>{item.nombre}<small>Aguardando resposta há {textoMinutos(item.minutos)}</small></span>
            <ChevronRight size={16} aria-hidden />
          </Link>
        </li>)}
      </ul>
    </CrmDialog>}
  </>;
}
