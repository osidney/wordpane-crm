"use client";
import {useSnoozes} from "@/components/ui/snoozes";
import {noticeKey} from "@/lib/activity";
import {useMemo,useRef} from "react"
import {quietNow,alertLabels,defaultAlerts,type Alerts} from "@/lib/settings-center"
import { StageBadge } from "./stage-badge";
import s from "./action-reminders.module.css";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ShieldAlert, ArrowUpRight, Bell, ChevronRight, ChevronUp, ChevronDown, ClipboardCheck, ContactRound, Filter, Layers, AtSign, RotateCcw, X } from "lucide-react";

export type Reminder = { conversationId?:string; taskReminder?:number; leadId?: string; name?: string; source?: string; funnel?: string; stage?: string; stageColor?: string | null;  kind?:"proposal"|"finance"|"incident"|"task"|"mention"|"crmMention"|"followup"|"entry"|"review"; href?:string; taskId?:string; id: string; version: number; contact: string; action: string; due: string };
export const reminderHref = (item: Reminder) => item.href ?? (item.kind
  ? "/tarefas/" + encodeURIComponent(item.taskId ?? item.id)
  : "/pipeline?oferta=" + encodeURIComponent(item.leadId ?? item.id));
export const isMentionReminder = (item: Reminder) => item.kind === "mention" || item.kind === "crmMention";
export const isArrival = (item: Reminder) => item.kind === "proposal" || item.kind === "finance" || item.kind === "incident" || item.kind === "entry" || item.kind === "review";
export const returnDay = (item:Reminder) => item.kind==="proposal" && item.version===2
  ? new Date(item.due).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"short"})
  : null;
export const reminderTime = (item: Reminder) => item.kind === "proposal" || item.kind === "finance" || item.kind === "incident" ? "Alerta" : isArrival(item) ? "Entrada" : isMentionReminder(item) ? "Menção" : "Prazo";
const endpoint = "/api/pipeline/action-reminders";
const RemindersContext = createContext<Reminder[]>([]);
export function useAllReminders() {
  return useContext(RemindersContext);
}
export function useActionReminders() {
  const {until}=useSnoozes();
  const all=useAllReminders();
  return useMemo(()=>all.filter(item=>!until[noticeKey(item)]),[all,until]);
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
        else if (res.status === 401 || res.status === 403) setItems([]);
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
    body: JSON.stringify({ kind: reminder.kind, leadId: reminder.leadId, id: reminder.id, version: reminder.version }) }).catch(() => null);
  if (res?.ok) window.dispatchEvent(new Event("action-reminders-changed"));
  return Boolean(res?.ok);
}

const kinds = {
  proposal: [ClipboardCheck, "Abrir proposta"],
  finance: [Bell, "Ver custos"],
  incident: [ShieldAlert, "Abrir conversa"],
  entry: [Bell, "Abrir negociação"],
  review: [ContactRound, "Revisar vínculo"],
  task: [ClipboardCheck, "Abrir tarefa"],
  mention: [AtSign, "Abrir tarefa"],
  crmMention: [AtSign, "Abrir menção"],
  followup: [RotateCcw, "Abrir follow-up"],
  offer: [Bell, "Abrir oferta"],
} as const;

export function orderedReminders(items: Reminder[]) {
  const priority = (r: Reminder) => r.kind === "incident" ? -1 : isArrival(r) ? 0 : isMentionReminder(r) ? 1 : 2;
  return [...items].sort((a,b) => priority(a)-priority(b) ||
    (priority(a) === 2 ? 1 : -1) * (Date.parse(a.due)-Date.parse(b.due)));
}

function ReminderCard({item, more, expand}: {item: Reminder; more: number; expand: () => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const kind = item.kind ?? "offer";
  const [Icon, label] = kinds[kind];
  const title = isArrival(item) || isMentionReminder(item) ? item.action :
    kind === "task" ? item.contact : kind === "followup" ? "Follow-up" : "Próxima ação";
  const date = new Date(item.due);
  async function close() {
    setBusy(true);
    setError(!(await dismissReminder(item)));
    setBusy(false);
  }
  return <article data-kind={kind} className={s.card}>
    <div className={s.line}>
      <span className={s.icon}><Icon size={19} aria-hidden /></span>
      <strong>{title}</strong>
      <time dateTime={item.due} title={reminderTime(item)}>
        {returnDay(item) ?? date.toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}
      </time>
      <button type="button" onClick={close} disabled={busy} aria-label={"Dispensar lembrete de "+item.contact}><X size={16}/></button>
    </div>
    <div className={s.body}>
      <p>{item.name ?? (isArrival(item) || isMentionReminder(item) ? item.contact : item.action)}</p>
      {item.stage && <div className={s.meta}><Filter size={14}/><span>{item.funnel}</span><ChevronRight size={14}/><StageBadge name={item.stage} color={item.stageColor}/></div>}
      {item.source && <div className={s.meta}>{item.source}</div>}
      {(kind==="offer" || kind==="followup") && <div className={s.meta}>{item.contact}</div>}
      {error && <div role="alert">Não foi possível dispensar. Tente novamente.</div>}
    </div>
    <div className={s.bottom}>
      {more>0 ? <button type="button" className={s.more} aria-expanded={false} onClick={expand}><Layers size={15}/>+{more} {more===1?"aviso":"avisos"}<ChevronUp size={15}/></button> : <small>WordPane CRM</small>}
      <Link href={reminderHref(item)} onClick={()=>{if(isMentionReminder(item)||isArrival(item)) void dismissReminder(item);}} className="bg-brand text-brand-fg hover:bg-brand-hover">{label}<ArrowUpRight size={16}/></Link>
    </div>
  </article>;
}

import {playAlert} from "@/components/settings/alert-tone"
const keyFor=noticeKey
export function ActionReminders({preferences=defaultAlerts}:{preferences?:Alerts}={}) {
  const all=useActionReminders()
  const known=useRef<Map<string,number>|null>(null)
  const [now,tick]=useState(0)
  const [local,setLocal]=useState<Alerts|null>(null)
  const prefs=local??preferences
  useEffect(()=>{
   const update=(e:Event)=>setLocal((e as CustomEvent<Alerts>).detail)
   window.addEventListener("crm-alerts",update)
   return ()=>window.removeEventListener("crm-alerts",update)
  },[])
  useEffect(()=>{
   const seen=known.current
   const next=new Map<string,number>()
   const date=Date.now()
   let play=false
   for(const item of all){
    const key=keyFor(item),kind=item.kind??"offer",setting=prefs.events[kind]
    next.set(key,seen?.get(key)??date)
    if(!seen||seen.has(key)||quietNow(prefs))continue
    if(setting.sound)play=true
    if(setting.desktop&&document.hidden&&"Notification" in window&&Notification.permission==="granted"){
     try{const note=new Notification(alertLabels[kind],{tag:key,silent:true});note.onclick=()=>{window.focus();note.close()}}catch{/* Unsupported on some mobile browsers. */}
    }
   }
   if(play)playAlert(prefs)
   known.current=next
   const id=window.setInterval(()=>tick(Date.now()),prefs.duration==="0"?30000:1000)
   return ()=>clearInterval(id)
  },[all,prefs])
  const items=orderedReminders(all.filter(r=>prefs.events[r.kind??"offer"].visible&&!quietNow(prefs)&&(prefs.duration==="0"||now-(known.current?.get(keyFor(r))??now)<Number(prefs.duration)*1000)))

  const [expanded,setExpanded] = useState(false);
  const open = (!prefs.stacked||expanded) && items.length>1;
  useEffect(()=>{if(items.length<2) setExpanded(false)},[items.length]);
  if (!items.length) return null;
  return <aside data-left={prefs.left} aria-label="Notificações" className={s.stack} data-depth={open?1:Math.min(items.length,3)}
    onKeyDown={e=>{if(e.key==="Escape" && open){e.stopPropagation();setExpanded(false)}}}>
    <span role="status" className="sr-only">{items.length} {items.length===1?"aviso":"avisos"}. {items[0]?.action} · {items[0]?.contact}</span>
    <div className={s.panel} data-open={open}>
      {open && prefs.stacked && <div className={s.head}><Bell size={16}/><strong>Notificações ({items.length})</strong>
        <button type="button" className={s.more} aria-expanded onClick={()=>setExpanded(false)}>Recolher<ChevronDown size={15}/></button></div>}
      {(open?items:items.slice(0,1)).map(item=><ReminderCard key={keyFor(item)} item={item} more={open?0:items.length-1} expand={()=>setExpanded(true)}/>)}
    </div>
  </aside>;
}
