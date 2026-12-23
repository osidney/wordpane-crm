"use client";

import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useActionState, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { Button } from "@/components/ui/button";
import { BusinessSection } from "@/components/ui/business-workspace";
import { formFieldClass as field } from "@/components/ui/form-field";
import { addDjenToCase, findDjen, type DjenState } from "./djen-actions";

const official = "https://comunica.pje.jus.br/consulta";
const states = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
const displayDate = (value: string) => value.split("-").reverse().join("/");

export function DjenPanel({ today, caseId = null, initialProcess = "", caseProcesses = [] }: {
  today: string; caseId?: string | null; initialProcess?: string; caseProcesses?: {number:string;court:string}[];
}) {
  const [result, submit, pending] = useActionState(findDjen.bind(null, caseId), {} as DjenState);
  const from = new Date(Date.parse(today) - 6 * 86_400_000).toISOString().slice(0, 10);
  const [filters, setFilters] = useState({ process: initialProcess, oab: "", uf: "", court: "", party: "", start: from, end: today });
  function change(key: keyof typeof filters) {
    return (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setFilters(current => ({ ...current, [key]: event.target.value }));
    };
  }
  const registeredProcesses = new Set(caseProcesses.map(item => item.number + ":" + item.court.replace(/[\s-]/g, "").toUpperCase()));
  const pages = Math.min(100, Math.ceil((result.total ?? 0) / 10));
  const current = result.filters?.page ?? 1;
  const controls = "grid min-w-0 gap-1.5 text-sm font-medium";
  return <BusinessSection title="Publicações do DJEN" actions={
    <a href={official} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-text">
      Portal do CNJ <ExternalLink size={14} aria-hidden />
    </a>
  }>
    <p className="text-sm text-text-2">
      Consulte publicações por número CNJ, OAB com UF ou nome da parte. {caseId && "Registre no histórico as publicações do processo vinculado ao caso."}
    </p>
    <form action={submit} className="grid gap-3 rounded-xl border bg-subtle p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={controls}>Processo CNJ<input name="process" value={filters.process} onChange={change("process")} maxLength={40} className={field} /></label>
        <label className={controls}>Número da OAB<input name="oab" value={filters.oab} onChange={change("oab")} maxLength={9} className={field} /></label>
        <label className={controls}>UF da OAB<select name="uf" className={field} value={filters.uf} onChange={change("uf")}>
          <option value="">Selecione</option>{states.map(uf => <option key={uf}>{uf}</option>)}
        </select></label>
        <label className={controls}>Tribunal<input name="court" value={filters.court} onChange={change("court")} placeholder="Ex. TJSC" maxLength={12} className={field} /></label>
        <label className={controls + " sm:col-span-2"}>Nome da parte<input name="party" value={filters.party} onChange={change("party")} maxLength={120} className={field} /></label>
        <label className={controls}>Disponibilizada de<input name="start" type="date" value={filters.start} onChange={change("start")} required className={field} /></label>
        <label className={controls}>Disponibilizada até<input name="end" type="date" value={filters.end} onChange={change("end")} required className={field} /></label>
      </div>
      <Button type="submit" disabled={pending} className="w-fit"><Search size={16} aria-hidden />{pending ? "Consultando…" : "Buscar publicações"}</Button>
    </form>
    {result.error && <p role="alert" className="rounded-lg bg-danger-tint p-3 text-sm text-danger-text">{result.error}</p>}
    {result.items && <>
      <p role="status" className="text-sm text-text-2">
        {result.total ? `${result.total} ${result.total === 1 ? "publicação encontrada" : "publicações encontradas"}` : "Nenhuma publicação encontrada."}
        {!!result.total && result.items.length === 0 && " Nenhuma publicação válida nesta página."}
      </p>
      {!!result.items.length && <ul className="grid gap-2">
        {result.items.map(item => <li key={item.id} className="min-w-0 space-y-2 rounded-xl border bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{item.title} · {item.court}</span>
            <span className="rounded-full bg-subtle px-2 py-1 text-xs text-text-2">
              {item.active ? "Disponibilizada em " + displayDate(item.day) : "Não ativa · " + displayDate(item.day)}
            </span>
          </div>
          <p className="text-sm text-text-2 [overflow-wrap:anywhere]">{item.process}{item.office && " · " + item.office}</p>
          {item.excerpt && <p className="text-sm [overflow-wrap:anywhere]">{item.excerpt}</p>}
          <div className="flex flex-wrap items-center gap-3">
            {item.url && <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-text underline">
              Certidão oficial <ExternalLink size={13} aria-hidden />
            </a>}
            {caseId && item.token && registeredProcesses.has(item.process + ":" + item.court) && <ActionForm action={addDjenToCase.bind(null, caseId)} label="Registrar no caso" secondary>
              <input type="hidden" name="publication" value={item.token} />
            </ActionForm>}
          </div>
        </li>)}
      </ul>}
      {result.filters && pages > 1 && <form action={submit} aria-label="Páginas do DJEN" className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        {Object.entries(result.filters).filter(([key]) => key !== "page").map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}

        <div className="flex gap-2">
          <PageControls page={current} pages={pages}
            previous={<Button type="submit" variant="outline" name="page" value={current - 1} disabled={pending || current <= 1}><PageLeft aria-hidden/><span>Anterior</span></Button>}
            next={<Button type="submit" variant="outline" name="page" value={current + 1} disabled={pending || current >= pages}><span>Próxima</span><PageRight aria-hidden/></Button>} />
        </div>
      </form>}
    </>}
  </BusinessSection>;
}
