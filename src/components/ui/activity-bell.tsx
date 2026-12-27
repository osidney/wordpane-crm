"use client";

import { AtSign, Bell, CheckCheck, ChevronRight, ClipboardCheck, Clock3, Inbox, Search, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CrmDialog } from "./crm-dialog";
import { useEsperas } from "@/components/esperando/estado";
import { UMBRAL_AVISO_MIN, URL_ESPERANDO, textoMinutos, type Espera } from "@/lib/esperando";
import { slaLabels, slaStatus } from "@/lib/sla";
import { urlDeConversacion } from "@/lib/avisos-sistema";
import {
  dismissReminder, isArrival, isMentionReminder, orderedReminders, reminderHref, reminderTime, useActionReminders,
} from "@/components/pipeline/action-reminders";
import s from "./activity-bell.module.css";

type Reminder = ReturnType<typeof useActionReminders>[number];
type Filter = "all" | "waiting" | "reminders";
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const date = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function elapsed(minutes: number) {
  if (minutes < 1440) return textoMinutos(minutes);
  const hours = Math.floor(minutes % 1440 / 60);
  return Math.floor(minutes / 1440) + " d" + (hours ? " " + hours + " h" : "");
}

function Notifications({ waiting, reminders, close }: {
  waiting: Espera[];
  reminders: Reminder[];
  close: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const count = waiting.length + reminders.length;
  const term = normalize(query);
  const now = Date.now();
  const waits = filter === "reminders" ? [] : waiting.filter(w => normalize(w.nombre).includes(term));
  const tasks = filter === "waiting" ? [] : orderedReminders(reminders.filter(r =>
    normalize([r.contact, r.action, reminderTime(r)].join(" ")).includes(term)
  ));
  const filters = [
    ["all", "Tudo", count], ["waiting", "Atendimento", waiting.length], ["reminders", "Lembretes", reminders.length],
  ] as const;
  return (
    <CrmDialog title="Notificações" icon={Bell} onClose={close}
      description={count ? count === 1 ? "1 pendência para revisar" : count + " pendências para revisar" : "Você está em dia"}
      footer={waiting.length ? <Link className={s.footer} href={URL_ESPERANDO} onClick={close}>
        Abrir fila de atendimento <ChevronRight size={16} aria-hidden />
      </Link> : undefined}>
      <div className={s.center}>
        {count > 0 && <div className={s.tools}>
          <div className={s.filters} role="group" aria-label="Filtrar notificações">
            {filters.map(([id, label, total]) => <button key={id} type="button" aria-pressed={filter === id}
              onClick={() => setFilter(id)}>{label}<span>{total}</span></button>)}
          </div>
          <div className={s.search}>
            <Search size={16} aria-hidden />
            <input aria-label="Buscar notificações" value={query} placeholder="Buscar por contato ou lembrete"
              onChange={e => setQuery(e.target.value)} />
            {query && <button type="button" aria-label="Limpar busca" onClick={() => setQuery("")}><X size={16} /></button>}
          </div>
        </div>}
        {tasks.length + waits.length === 0 && <div role="status" className={s.empty}>
          {count ? <Search size={25} /> : <CheckCheck size={28} />}
          <strong>{count ? "Nenhuma notificação encontrada" : "Tudo em dia"}</strong>
          {count ? <button type="button" onClick={() => {setQuery("");setFilter("all")}}>Ver todas as notificações</button>
            : <p>Seus lembretes e atendimentos pendentes aparecerão aqui.</p>}
        </div>}
        {waits.length > 0 && <section aria-label="Aguardando resposta">
          <h3>Aguardando resposta <span>{waits.length}</span></h3>
          <ul>{waits.map(item => {
            const state = item.sla && slaStatus(item.sla, now);
            return <li key={item.id}>
              <Link className={s.row} data-state={state} href={urlDeConversacion(item.id) + "&vista=esperando"} onClick={close}>
                <span className={s.icon}><Inbox size={18} aria-hidden /></span>
                <span className={s.content}><strong>{item.nombre}</strong>
                  <small>{state ? slaLabels[state] : "Aguardando atendimento"}</small>
                </span>
                <time dateTime={item.desde} className={s.clock} title={"Aguardando resposta há " + textoMinutos(item.minutos)}>
                  <Clock3 size={13} aria-hidden />{elapsed(item.minutos)}
                </time>
                <ChevronRight size={16} aria-hidden />
              </Link>
            </li>;
          })}</ul>
        </section>}
        {tasks.length > 0 && <section aria-label="Lembretes e alertas">
          <h3>Lembretes e alertas <span>{tasks.length}</span></h3>
          <ul>{tasks.map(item => {
            const mention = isMentionReminder(item);
            const notice = mention || isArrival(item);
            const Icon = mention ? AtSign : item.kind === "incident" ? ShieldAlert : notice ? Bell : ClipboardCheck;
            const past = !notice && Date.parse(item.due) < now;
            return <li key={(item.kind ?? "offer") + item.id}>
              <Link className={s.row} data-state={past || item.kind === "incident" ? "overdue" : "notice"}
                href={reminderHref(item)} onClick={() => {
                  if (notice) void dismissReminder(item);
                  close();
                }}>
                <span className={s.icon}><Icon size={18} aria-hidden /></span>
                <span className={s.content}><strong>{item.action}</strong>
                  <small>{item.contact && item.contact + " · "}{past ? "Prazo vencido" : reminderTime(item)}</small>
                </span>
                <time className={s.clock} dateTime={item.due}>{date.format(new Date(item.due))}</time>
                <ChevronRight size={16} aria-hidden />
              </Link>
            </li>;
          })}</ul>
        </section>}
      </div>
    </CrmDialog>
  );
}

/** Uses the same permission-filtered feeds as Meu dia. No extra polling. */
export function ActivityBell() {
  const [host, setHost] = useState<Element | null>(null);
  const reminders = useActionReminders();
  const waiting = (useEsperas() ?? []).filter(w => w.minutos >= UMBRAL_AVISO_MIN);
  const count = reminders.length + waiting.length;
  return <>
    <button type="button" title="Notificações" aria-haspopup="dialog" aria-expanded={!!host}
      aria-label={count ? `Notificações (${count})` : "Notificações"}
      className="wp-notification-button"
      onClick={e => setHost(e.currentTarget.closest(".app-marco") ?? document.body)}>
      <Bell size={18} strokeWidth={1.8} aria-hidden />
      {count > 0 && <span aria-hidden>{count > 99 ? "99+" : count}</span>}
    </button>
    {host && createPortal(<Notifications reminders={reminders} waiting={waiting} close={() => setHost(null)} />, host)}
  </>;
}
