"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  CalendarClock, ChevronLeft, ChevronRight, CircleCheck, Copy, FilePenLine,
  FileText, Hourglass, Search, ArrowUpRight, X, ClipboardList,
} from "lucide-react";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { PageControls } from "@/components/ui/page-controls";
import { brl, localDate, type Summary } from "@/lib/proposals";
import { matches, proposalDirectory, validity, type Filter, type Order } from "./directory";
import s from "./directory.module.css";

const labels = {
  "": "Todas as situações", draft: "Rascunhos", open: "Aguardando aceite",
  soon: "Vencem em até 3 dias", expired: "Validade encerrada", accepted: "Aceitas", published: "Todas as publicadas",
};
const metrics = [
  { key: "draft", icon: FilePenLine, tone: "blue" },
  { key: "open", icon: Hourglass, tone: "brand" },
  { key: "soon", icon: CalendarClock, tone: "amber" },
  { key: "accepted", icon: CircleCheck, tone: "teal" },
] as const;
const sum = (rows: Summary[]) => rows.reduce((total, r) => total + r.totalCents, 0);
const pageSize = 12;

function ProposalRow({ item, today, canEdit }: { item: Summary; today: string; canEdit: boolean }) {
  const days = validity(item, today);
  const state = days === null ? item.status : days < 0 ? "expired" : days <= 3 ? "soon" : "open";
  const Icon = state === "accepted" ? CircleCheck : state === "draft" ? FilePenLine : state === "open" ? Hourglass : CalendarClock;
  const label = state === "accepted" ? "Aceita" : state === "draft" ? "Rascunho" :
    state === "expired" ? "Expirada" : state === "open" ? "Aguardando aceite" :
    days === 0 ? "Vence hoje" : days === 1 ? "Vence amanhã" : "Vence em " + days + " dias";
  const path = "/propostas?id=" + encodeURIComponent(item.id);
  return <li className={s.row} data-status={state}>
    <Link href={path} className={s.main}>
      <span className={s.icon}><FileText size={18} aria-hidden /></span>
      <span className={s.identity}><strong>{item.title}</strong><small>{item.customerName}{item.dealTitle && " · " + item.dealTitle}</small></span>
      <span className={s.status}><Icon size={14} aria-hidden />{label}</span>
      <span className={s.date}><small>Validade</small>{localDate(item.validUntil)}</span>
      <span className={s.date}><small>Vencimento</small>{localDate(item.dueDate)}</span>
      <span className={s.amount}><small>Valor total</small>{brl(item.totalCents)}</span>
    </Link>
    <div className={s.actions}>
      {canEdit && <Link aria-label={"Usar como base: " + item.title} title="Usar como base de uma nova proposta"
        href={"/propostas?nova=1&base=" + encodeURIComponent(item.id)} prefetch={false}><Copy size={16} /></Link>}
      <Link className={s.open} href={canEdit && item.status === "draft" ? path + "&editar=1" : path}>
        {canEdit && item.status === "draft" ? "Editar" : "Abrir"}<ArrowUpRight size={15} aria-hidden />
      </Link>
    </div>
  </li>;
}

export function ProposalDirectory({ list, today, contactId, leadId, canEdit = false }: { list: Summary[]; today: string; contactId?: string; leadId?: string; canEdit?: boolean }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("");
  const [order, setOrder] = useState<Order>("recent");
  const [page, setPage] = useState(1);
  const panel = useRef<HTMLElement>(null);
  const rows = proposalDirectory(list, today, search, filter, order);
  const pages = Math.ceil(rows.length / pageSize);
  const current = Math.min(page, pages || 1);
  function change(next: Filter) { setFilter(next); setPage(1); }
  function clear() { setSearch(""); setOrder("recent"); change(""); }
  function go(next: number) {
    setPage(next);
    panel.current?.scrollIntoView({ block: "start" });
  }
  return <>
    <MetricGrid>
      {metrics.map(({key, icon, tone}) => {
        const selected = list.filter(item => matches(item, key, today));
        return <button key={key} className={s.metric} type="button" aria-pressed={filter === key}
          onClick={() => change(filter === key ? "" : key)}>
          <Metric label={labels[key]} icon={icon} value={selected.length} tone={tone}>
            <small>{brl(sum(selected))} {key === "accepted" ? "em aceites" : "em propostas"}</small>
          </Metric>
        </button>;
      })}
    </MetricGrid>
    <section className={s.panel} ref={panel}>
      <div className={s.heading}>
        <h2><ClipboardList size={18} aria-hidden />{contactId ? "Propostas do contato" : "Propostas comerciais"}
          <span className="wp-count">{rows.length}</span>
        </h2>
        <div aria-live="polite">Total da seleção <strong>{brl(sum(rows))}</strong></div>
        {contactId && <Link href="/propostas">Ver todos os contatos</Link>}
      </div>
      <div className={s.tools}>
        <div className={s.search}>
          <Search size={16} aria-hidden />
          <input aria-label="Buscar propostas" placeholder="Título, cliente, negociação ou código"
            value={search} onChange={e => {setSearch(e.target.value);setPage(1)}} />
          {search && <button type="button" aria-label="Limpar busca" onClick={() => { setSearch(""); setPage(1); }}><X size={16} /></button>}
        </div>
        <select aria-label="Filtrar por situação" value={filter} onChange={e=>change(e.target.value as Filter)}>
          {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <select aria-label="Ordenar propostas" value={order} onChange={e=>{setOrder(e.target.value as Order);setPage(1)}}>
          <option value="recent">Última atualização</option>
          <option value="validity">Validade mais próxima</option>
          <option value="value">Maior valor</option>
          <option value="customer">Cliente de A a Z</option>
        </select>
        {(search || filter || order !== "recent") && <button type="button" onClick={clear}>Limpar filtros</button>}
      </div>
      <ul>{rows.slice((current-1)*pageSize,current*pageSize).map(item =>
        <ProposalRow canEdit={canEdit} key={item.id} item={item} today={today}/>)}</ul>
      {!rows.length && <div className={s.empty}>
        <FileText size={28} aria-hidden />
        <strong>{list.length ? "Nenhuma proposta corresponde aos filtros" : "Crie sua primeira proposta"}</strong>
        <p>{list.length ? "Ajuste a busca ou a situação para ver outros resultados." : "Selecione um cliente e adicione os itens do seu catálogo."}</p>
        {canEdit && !list.length && <Link href={"/propostas?nova=1" + (contactId ? "&contactId=" + encodeURIComponent(contactId) : "") + (leadId ? "&leadId=" + encodeURIComponent(leadId) : "")}>Começar proposta</Link>}
      </div>}
      {pages > 1 && <PageControls page={current} pages={pages} label="Páginas de propostas"
        previous={<button type="button" disabled={current===1} onClick={()=>go(current-1)}><ChevronLeft/><span>Anterior</span></button>}
        next={<button type="button" disabled={current===pages} onClick={()=>go(current+1)}><span>Próxima</span><ChevronRight/></button>} />}
    </section>
  </>;
}
