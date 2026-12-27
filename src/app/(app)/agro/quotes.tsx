import Link from "next/link";
import { FileSignature } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { RecordStatus } from "@/components/ui/record-status";
import { EmptyState } from "@/components/ui/empty-state";
import { formatMoneyCents } from "@/lib/money";
import { todayInBrazil } from "@/server/asaas/types";
import { statuses } from "@/lib/proposals";
import type { AgroQuote } from "@/server/agro/service";

const small = buttonVariants({variant:"outline",size:"sm"});

export function Quotes({ rows, agenda, edit, detail, filtered }: {
  rows: AgroQuote[]; agenda:boolean; edit:boolean; detail:boolean; filtered:boolean;
}) {
  if (!rows.length) return <EmptyState icon={FileSignature}
    title={filtered?"Nenhuma cotação encontrada":"Nenhuma cotação registrada"}
    description={filtered?"Tente outra busca ou limpe os filtros.":edit
      ? "Escolha o cliente na ficha de uma propriedade para criar a primeira cotação."
      : "As propostas vinculadas às propriedades aparecerão aqui."}/>;
  const today = todayInBrazil();
  return <ul className="divide-y">{rows.map(quote=><li key={quote.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
    <div className="grid min-w-0 flex-[1_1_17rem] gap-1">
      <Link className="font-semibold hover:underline" href={"/propostas?id="+quote.id}>{quote.title}</Link>
      <p className="text-sm text-text-2">{quote.customerName}
        {!detail && <> · <Link className="text-brand-text hover:underline" href={"/agro?propriedade="+quote.propertyId}>{quote.property}</Link></>}
      </p>
      <p className="text-xs text-text-2">Validade · <time dateTime={quote.validUntil}>{quote.validUntil.split("-").reverse().join("/")}</time>
        {agenda && quote.status==="published" && quote.sent && <Link className="ml-3 text-brand-text underline"
          href={"/agenda?vista=dia&tipo=proposal&data="+quote.validUntil+"#proposal-"+quote.id}>Ver na Agenda</Link>}
      </p>
      {quote.status==="published" && quote.sent && quote.returnOn && quote.validUntil>=today && <p className="flex flex-wrap items-center gap-2 text-xs">
        <RecordStatus tone={quote.returnOn<=today?"attention":"neutral"}>
          {quote.returnOn<today?"Retorno em atraso":quote.returnOn===today?"Retorno hoje":"Retorno programado"} · {quote.returnOn.split("-").reverse().join("/")}
        </RecordStatus>
        {agenda && <Link className="text-brand-text underline"
          href={"/agenda?vista=dia&tipo=proposal&data="+quote.returnOn+"#proposal-"+quote.id+"-retorno"}>Ver retorno na Agenda</Link>}
      </p>}
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <strong className="text-sm tabular-nums">{formatMoneyCents(quote.totalCents,"BRL")}</strong>
      <RecordStatus tone={quote.status==="accepted"?"active":quote.status==="published"?"attention":"neutral"}>
        {quote.status==="published" && quote.validUntil<today?"Vencida":statuses[quote.status]}
      </RecordStatus>
      {quote.status==="draft" && edit ? <Link href={"/propostas?id="+quote.id+"&editar=1"} className={small}>Editar rascunho</Link>
        : <Link href={"/propostas?id="+quote.id} className={small}>Ver proposta</Link>}
    </div>
  </li>)}</ul>;
}
