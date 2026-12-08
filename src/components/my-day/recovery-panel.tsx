"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, MessageSquareText, Plus, Sparkles } from "lucide-react";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { RecoveryKind } from "@/server/my-day/recovery";
import styles from "./day.module.css";

export type RecoveryCard = {
  kind: RecoveryKind;
  source: string;
  lead: string;
  conversation: string;
  proposal: string | null;
  name: string;
  title: string | null;
  evidence: string | null;
  evidenceId: string | null;
  validUntil: string | null;
  amountCents: number | null;
  canDraft: boolean;
};

const labels = {
  quote:"Orçamento sem resposta",
  expiry:"Proposta perto do vencimento",
  payment:"Proposta aceita com pagamento pendente",
} satisfies Record<RecoveryKind,string>;

function RecoveryItem({row, canTask}: {row:RecoveryCard; canTask:boolean}) {
  const router = useRouter();
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const conversation = "/inbox?"+new URLSearchParams({
    conversation:row.conversation,...(row.evidenceId ? {message:row.evidenceId} : {}),
  });
  async function prepare() {
    setPending(true);
    setError("");
    try {
      const response=await fetch("/api/pipeline/recovery",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({kind:row.kind,source:row.source})});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error?.message ?? "Não foi possível preparar a resposta.");
      router.push(conversation+"&"+new URLSearchParams({retomada:result.id}));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível preparar a resposta.");
      setPending(false);
    }
  }
  const detail = row.kind === "expiry" && row.validUntil
    ? row.title + " · vence em " + row.validUntil.split("-").reverse().join("/")
    : row.kind === "payment" ? row.title : row.evidence;
  const amount = row.amountCents===null ? "" : new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(row.amountCents/100);
  return <li className="space-y-2 px-4 py-3">
    <div>
      <p className="text-xs font-semibold text-brand-text">{labels[row.kind]}</p>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
        <p className="text-sm font-semibold">{row.name}</p>
        {amount && <span className="text-xs font-semibold tabular-nums">{amount}</span>}
      </div>
      {detail && <p className="mt-1 line-clamp-2 break-words text-xs text-text-2">{detail}</p>}
    </div>
    <div className="flex flex-wrap gap-2">
      {row.canDraft && <Button size="sm" variant="outline" disabled={pending} onClick={()=>void prepare()}>
        <MessageSquareText size={14} aria-hidden />{pending ? "Preparando…" : "Revisar resposta"}
      </Button>}
      {canTask && <Link className={buttonVariants({size:"sm",variant:"outline"})} href={"/tarefas?"+new URLSearchParams({nova:"1",tipo:"lead",origem:row.lead,titulo:"Retomar negociação"})}>
          <Plus size={14} aria-hidden /> Criar tarefa
        </Link>}
      <Link href={row.kind === "expiry" && row.proposal ? "/propostas?"+new URLSearchParams({id:row.proposal}) :
        row.kind === "payment" ? "/pipeline?"+new URLSearchParams({oferta:row.lead}) : conversation}
        className="inline-flex items-center gap-1 px-1 text-xs font-semibold text-brand-text hover:underline">
        {row.kind === "expiry" ? "Ver proposta" : row.kind === "payment" ? "Ver negociação" : "Ver mensagem"}
        <ArrowUpRight size={13} aria-hidden />
      </Link>
    </div>
    {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
  </li>;
}

export function RecoveryPanel({rows,canTask}:{rows:RecoveryCard[];canTask:boolean}) {
  return <section id="retomar-vendas" aria-label="Vendas para retomar" className={styles.sidePanel}>
    <h2 className={styles.sideHeading}>
      <span className={styles.sideIcon}><Sparkles size={17} aria-hidden /></span>
      Vendas para retomar
      <span className={styles.sideCount}>{rows.length}</span>
    </h2>
    {!rows.length && <p className={styles.sideEmpty}>Nenhuma oportunidade para retomar no momento.</p>}
    {rows.length > 0 && <ul className="divide-y border-t">
      {rows.slice(0,3).map(row=><RecoveryItem key={row.kind+row.source} row={row} canTask={canTask}/>)}
    </ul>}
    {rows.length > 3 && <details className={styles.moreRows}>
      <summary>Ver mais ({rows.length-3})</summary>
      <ul className="divide-y">
        {rows.slice(3).map(row=><RecoveryItem key={row.kind+row.source} row={row} canTask={canTask}/>)}
      </ul>
    </details>}
  </section>;
}
