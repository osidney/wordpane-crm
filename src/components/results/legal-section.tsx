"use client";

import Link from "next/link";
import { Scale } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { formatMoneyCents } from "@/lib/money";
import type { legalResults } from "@/server/legal/results";

export function LegalResultsSection({data,error,loading}:{
  data:NonNullable<Awaited<ReturnType<typeof legalResults>>>|null;error:string|null;loading:boolean;
}) {
  if(!data)return <p role={error?"alert":"status"} className="rounded-xl border bg-card p-4 text-sm">{error??"Carregando indicadores de Advocacia…"}</p>;
  const {total,groups,finance}=data;
  return <div className="space-y-4" aria-busy={loading}>
    <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Scale size={20} className="text-brand-text" aria-hidden/> Escritório em números</h2>
        <Link className={buttonVariants({variant:"outline",size:"sm"})} href="/advocacia?guia=prazos">Abrir Central de prazos</Link>
      </header>
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-6">{[
        ["Casos ativos",total.cases],["Prazos no período",total.deadlines],["Prazos a confirmar",total.pending],
        ["Prazos vencidos",total.overdue],["Documentos pendentes",total.documents],["Tempo registrado",Math.floor(total.minutes/60)+" h "+(total.minutes%60)+" min"],
      ].map(([label,value])=><div key={label} className="rounded-xl border bg-subtle p-3 text-sm"><dt className="text-text-2">{label}</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd></div>)}</dl>
    </section>
    <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
      <h3 className="font-semibold">Carga por área e responsável</h3>
      {groups.length?<ul className="divide-y">{groups.map((group,index)=><li key={index} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
        <span><strong>{group.practice}</strong><small className="block text-text-2">{group.owner}</small></span>
        <span>{group.cases} casos ativos · {group.deadlines} prazos em aberto</span>
      </li>)}</ul>:<p className="text-sm text-text-2">Nenhum caso ativo no escopo.</p>}
    </section>
    {finance&&<section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
      <h3 className="font-semibold">Honorários e despesas</h3>
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">{[
        ["Honorários contratados",finance.contracted],["Recebidos ou confirmados",finance.paid],["Cobranças vencidas",finance.overdue],["Despesas lançadas",finance.expenses],
      ].map(([label,value])=><div key={label} className="rounded-xl border bg-subtle p-3 text-sm"><dt className="text-text-2">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{formatMoneyCents(Number(value),"BRL")}</dd></div>)}</dl>
      <p className="text-xs text-text-2">O período considera o aceite da proposta, a criação da cobrança e o lançamento da despesa.</p>
    </section>}
    {error&&<p role="alert" className="text-sm text-danger-text">{error}</p>}
  </div>;
}
