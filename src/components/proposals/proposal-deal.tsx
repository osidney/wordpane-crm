"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ChevronRight, CircleCheck, FileText, Files, Layers, Plus } from "lucide-react";
import { servicePath } from "@/lib/client-services";
import { formatMoneyCents } from "@/lib/money";
import { brl, localDate, type Document, type ProposalDeal, type ProposalLink, type Summary } from "@/lib/proposals";
import { useData } from "@/components/prospecting/common";
import { Status } from "./shared";
import s from "./proposals.module.css";
import css from "./proposal-deal.module.css";

export function DealLink({ proposal: p }: { proposal: ProposalLink & {contactId: string; status: Summary["status"]} }) {
  if (!p.leadId) return null;
  return <div className={css.binding}>
    <Layers aria-hidden size={18} />
    <div>
      <small>Negociação vinculada</small>
      <strong>{p.dealTitle || "Negociação"} · #{p.leadId.slice(-6)}</strong>
    </div>
    <Link href={servicePath(p.contactId,p.leadId)} className={s.secondary}>
      {p.status === "accepted" ? "Ver serviço" : "Abrir negociação"} <ArrowUpRight aria-hidden size={15} />
    </Link>
  </div>;
}

export function DealField({ contactId, chosen, missing, deals, error, onChange }: {
  contactId: string; chosen?: ProposalDeal; missing: boolean; deals?: ProposalDeal[];
  error?: string; onChange: (id: string) => void;
}) {
  if (error) return <p role="alert">Não foi possível consultar as negociações. Clique em Atualizar dados.</p>;
  if (!deals) return <small role="status">Consultando negociações…</small>;
  if (!deals.length && !missing) return <small>Este contato ainda não tem negociações. Você pode salvar o rascunho mesmo assim.</small>;
  return <div className={css.field}>
    <label>
      <span><Layers size={16} aria-hidden /> Negociação vinculada</span>
      <select value={chosen?.id ?? ""} required onChange={e => onChange(e.target.value)}>
        <option disabled value="">Selecione a negociação</option>
        {deals.map(d => <option key={d.id} value={d.id}>{d.title} · {d.stage} · #{d.id.slice(-6)}</option>)}
      </select>
    </label>
    {chosen ? <>
      <div className={css.row}>
        <small>{[chosen.funnel, chosen.stage, chosen.service !== chosen.title && chosen.service,
          chosen.amountCents !== null && chosen.currency && formatMoneyCents(chosen.amountCents, chosen.currency),
          chosen.cycle === "monthly" ? "Mensal" : "Pagamento único"].filter(Boolean).join(" · ")}</small>
        <Link href={servicePath(contactId, chosen.id)} target="_blank" rel="noopener noreferrer">
          Ver negociação <ArrowUpRight size={14} aria-hidden />
        </Link>
      </div>
      <small>O aceite e a cobrança ficam vinculados a esta negociação.{chosen.cycle === "monthly" && " O aceite gera uma cobrança, sem criar uma assinatura automática."}</small>
    </> : missing
      ? <p role="alert">A negociação anterior não está disponível. Selecione outra ou confira o cadastro do contato.</p>
      : <small>Escolha qual negociação deve receber o aceite e a cobrança desta proposta.</small>}
  </div>;
}

type Preview = Document & ProposalLink & { contactId: string };

export function ContactProposals({ list, selectedId, today, canEdit }: { list: Summary[]; selectedId?: string; today: string; canEdit: boolean }) {
  const [choice, select] = useState(selectedId);
  const selected = list.find(item => item.id === choice) ?? list[0];
  const preview = useData<{proposal: Preview}>(selected ? "/api/proposals/" + encodeURIComponent(selected.id) : null);
  const p = preview.data?.proposal;
  return <div className={css.comparison}>
    <section className={s.panel}>
      <h2><Files size={18} aria-hidden />Propostas do contato <span className="wp-count">{list.length}</span></h2>
      <div className={css.choices}>
        {list.map(item => <button key={item.id} type="button" aria-pressed={selected?.id === item.id}
          onClick={() => select(item.id)}>
          <span className={css.identity}>
            <FileText size={18} aria-hidden />
            <span><strong>{item.title}</strong><small>#{item.id.slice(-6)} · {item.dealTitle || item.customerName}</small></span>
            <ChevronRight size={15} aria-hidden />
          </span>
          <span className={css.row}>
            <Status status={item.status} expired={item.validUntil < today} />
            <b>{brl(item.totalCents)}{item.dealCycle === "monthly" && "/mês"}</b>
          </span>
        </button>)}
      </div>
    </section>
    <section className={css.preview} aria-live="polite">
      {preview.error || (p && p.contactId !== selected?.contactId)
        ? <p role="alert">Esta proposta não está mais disponível para este contato. Atualize a página.</p>
        : p ? <>
          <div className={css.cover}>
            <strong>{p.issuer}</strong>
            <span>Proposta comercial #{p.id.slice(-6)}</span>
          </div>
          <div className={css.paper}>
            <div className={css.row}>
              <span>{p.customer.name}</span>
              <Status status={p.status} expired={p.validUntil < today} />
            </div>
            <div>
              <h2>{p.title}</h2>
              <small>Validade até {localDate(p.validUntil)} · Vencimento em {localDate(p.dueDate)}</small>
            </div>
            {p.description && <p>{p.description}</p>}
            <div>
              <h3>Escopo da proposta</h3>
              {p.items.map((item,index) => <div key={index} className={css.line}>
                <CircleCheck size={16} aria-hidden />
                <div>{item.quantity} × {item.name}{item.description && <small>{item.description}</small>}</div>
                <strong>{brl(item.quantity * item.unitCents)}</strong>
              </div>)}
            </div>
            <div className={css.total}>
              <span>{p.dealCycle === "monthly" ? "Investimento mensal" : "Valor da proposta"}</span>
              <strong>{brl(p.totalCents)}{p.dealCycle === "monthly" && "/mês"}</strong>
            </div>
            <DealLink proposal={p} />
            <div className={css.row}>
              {canEdit && p.leadId && <Link className={s.secondary} href={"/propostas?" + new URLSearchParams({
                nova:"1", contactId:p.contactId, leadId:p.leadId,
              })}><Plus size={15} aria-hidden />Nova nesta negociação</Link>}
              <Link className={s.primary} href={"/propostas?id=" + encodeURIComponent(p.id)}>
                Abrir proposta <ArrowUpRight size={15} aria-hidden />
              </Link>
            </div>
          </div>
        </> : <p>Carregando proposta…</p>}
    </section>
  </div>;
}
