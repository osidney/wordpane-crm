"use client";

import { AtSign, Bell, CheckCheck, ChevronRight, ClipboardCheck, Clock3, Inbox, Search, ShieldAlert, X } from "lucide-react";
import {ActivityBrief,Snooze} from "./activity-brief";
import {useSnoozes} from "./snoozes";
import {noticeKey,waitKey,recordKey} from "@/lib/activity";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CrmDialog } from "./crm-dialog";
import { useEsperas } from "@/components/esperando/estado";
import { UMBRAL_AVISO_MIN, URL_ESPERANDO, textoMinutos, type Espera } from "@/lib/esperando";
import { slaLabels, slaStatus } from "@/lib/sla";
import { urlDeConversacion } from "@/lib/avisos-sistema";
import {
  returnDay, dismissReminder, isArrival, isMentionReminder, orderedReminders, reminderHref, reminderTime, useAllReminders,
} from "@/components/pipeline/action-reminders";
import s from "./activity-bell.module.css";

type Reminder = ReturnType<typeof useAllReminders>[number];
type Filter = "all" | "waiting" | "reminders" | "snoozed";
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
  const {until}=useSnoozes();
  const active=waiting.filter(w=>!until[waitKey(w)]);
  const current=reminders.filter(r=>!until[noticeKey(r)]);
  const count=active.length+current.length;
  const total=waiting.length+reminders.length;
  const hidden=filter==="snoozed";
  const alerts=current.filter(r=>r.kind==="incident" || r.kind==="finance").length;
  const mentions=current.filter(isMentionReminder).length;
  const returns=current.filter(r=>r.kind==="proposal" || r.kind==="followup").length;
  const counts={atendimentos:active.length,foraDoPrazo:active.filter(w=>w.sla && slaStatus(w.sla,Date.now())==="overdue").length,
    alertas:alerts,mencoes:mentions,retornos:returns,outros:current.length-alerts-mentions-returns};
  const term = normalize(query);
  const now = Date.now();
  const waits = filter === "reminders" ? [] : waiting.filter(w => !!until[waitKey(w)]===hidden && normalize(w.nombre).includes(term));
  const tasks = filter === "waiting" ? [] : orderedReminders(reminders.filter(r => !!until[noticeKey(r)]===hidden &&
    normalize([r.contact, r.action, reminderTime(r)].join(" ")).includes(term)
  ));
  const groups=new Map<string,Reminder[]>();
  for(const item of tasks){
    const id=recordKey(item);
    const items=groups.get(id);
    if(items)items.push(item);
    else groups.set(id,[item]);
  }
  const waitRecords=new Set(waits.map(w=>"conversation:"+w.id));
  const separate=Array.from(groups).filter(([id])=>!waitRecords.has(id));
  const separateCount=separate.reduce((n,[,rows])=>n+rows.length,0);
  function renderReminder(item:Reminder) {
    const mention = isMentionReminder(item);
    const notice = mention || isArrival(item);
    const Icon = mention ? AtSign : item.kind === "incident" ? ShieldAlert : notice ? Bell : ClipboardCheck;
    const past = !notice && Date.parse(item.due) < now;
    return <li className={s.item} key={noticeKey(item)}>
      <Link className={s.row} data-state={past || item.kind === "incident" ? "overdue" : "notice"}
        href={reminderHref(item)} onClick={() => {
          if (notice) void dismissReminder(item);
          close();
        }}>
        <span className={s.icon}><Icon size={18} aria-hidden /></span>
        <span className={s.content}><strong>{item.action}</strong>
          <small>{item.contact && item.contact + " · "}{past ? "Prazo vencido" : reminderTime(item)}</small>
        </span>
        <time className={s.clock} dateTime={item.due}>{returnDay(item) ?? date.format(new Date(item.due))}</time>
        <ChevronRight size={16} aria-hidden />
      </Link>
      <Snooze id={noticeKey(item)} name={item.action} deadline={!item.kind?Date.parse(item.due):undefined}/>
    </li>;
  }
  const filters = [
    ["all", "Tudo", count], ["waiting", "Atendimento", active.length], ["reminders", "Lembretes", current.length], ["snoozed","Adiados",total-count],
  ] as const;
  return (
    <CrmDialog title="Notificações" icon={Bell} onClose={close}
      description={count ? count === 1 ? "1 pendência para revisar" : count + " pendências para revisar" : "Você está em dia"}
      footer={waiting.length ? <Link className={s.footer} href={URL_ESPERANDO} onClick={close}>
        Abrir fila de atendimento <ChevronRight size={16} aria-hidden />
      </Link> : undefined}>
      <div className={s.center}>
        {total > 0 && <div className={s.tools}>
          {count>0 && <ActivityBrief key={JSON.stringify(counts)} counts={counts}/>}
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
          {total ? <Search size={25} /> : <CheckCheck size={28} />}
          <strong>{total ? "Nenhuma notificação encontrada" : "Tudo em dia"}</strong>
          {total ? <button type="button" onClick={() => {setQuery("");setFilter("all")}}>Ver todas as notificações</button>
            : <p>Seus lembretes e atendimentos pendentes aparecerão aqui.</p>}
        </div>}
        {waits.length > 0 && <section aria-label="Aguardando resposta">
          <h3>Aguardando resposta <span>{waits.length}</span></h3>
          <ul>{waits.map(item => {
            const related=groups.get("conversation:"+item.id);
            const state = item.sla && slaStatus(item.sla, now);
            return <li className={s.item} key={waitKey(item)}>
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
              <Snooze id={waitKey(item)} name={item.nombre}/>
              {related && <details className={s.cluster}>
                <summary>{related.length} {related.length===1?"aviso desta conversa":"avisos desta conversa"}</summary>
                <ul>{related.map(renderReminder)}</ul>
              </details>}
            </li>;
          })}</ul>
        </section>}
        {separateCount > 0 && <section aria-label="Lembretes e alertas">
          <h3>Lembretes e alertas <span>{separateCount}</span></h3>
          <ul>{separate.map(([id,group])=>{
            const rows=group.map(renderReminder);
            return rows.length===1 ? rows[0] : <li key={id} className={s.cluster}><details>
              <summary>{group[0]?.contact || group[0]?.action} · {rows.length} avisos relacionados</summary>
              <ul>{rows}</ul>
            </details></li>;
          })}</ul>
        </section>}
      </div>
    </CrmDialog>
  );
}

/** Uses the same permission-filtered feeds as Meu dia. No extra polling. */
export function ActivityBell() {
  const [host, setHost] = useState<Element | null>(null);
  const [mobileActions, setMobileActions] = useState<HTMLElement | null>(null);
  // Só o botão muda de lugar. O diálogo permanece aberto ao girar a tela.
  useEffect(() => {
    const slot = document.getElementById("crm-mobile-actions");
    if (!slot) return;
    const desktop = window.matchMedia("(min-width: 64rem)");
    const sync = () => setMobileActions(desktop.matches ? null : slot);
    sync();
    desktop.addEventListener("change", sync);
    return () => desktop.removeEventListener("change", sync);
  }, []);
  const reminders = useAllReminders();
  const waiting = (useEsperas() ?? []).filter(w => w.minutos >= UMBRAL_AVISO_MIN);
  const {until}=useSnoozes();
  const count = reminders.filter(r=>!until[noticeKey(r)]).length + waiting.filter(w=>!until[waitKey(w)]).length;
  const trigger = (
    <button type="button" title="Notificações" aria-haspopup="dialog" aria-expanded={!!host}
      aria-label={count ? `Notificações (${count})` : "Notificações"}
      className="wp-notification-button"
      onClick={e => setHost(e.currentTarget.closest(".app-marco") ?? document.body)}>
      <Bell size={18} strokeWidth={1.8} aria-hidden />
      {count > 0 && <span aria-hidden>{count > 99 ? "99+" : count}</span>}
    </button>
  );
  return <>
    {mobileActions ? createPortal(trigger, mobileActions) : trigger}
    {host && createPortal(<Notifications reminders={reminders} waiting={waiting} close={() => setHost(null)} />, host)}
  </>;
}
