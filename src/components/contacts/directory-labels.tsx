"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ChevronDown, Search, Tags, X } from "lucide-react";
import { LabelChip, LabelFilter, type useLabels } from "@/components/contact-labels";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";
import { matchesQuery } from "@/lib/search";
import styles from "./contacts-directory.module.css";

type Data = ReturnType<typeof useLabels>;
type FilterProps = { data: Data; value: string[]; onChange: (ids: string[]) => void };
const limit = 20;

export function DirectoryLabelFilter({ data, value, onChange }: FilterProps) {
  const [open, setOpen] = useState(false);
  if (!data.admin && !data.labels.length && !value.length && !data.error && !data.views.length) return null;
  const first = data.labels.find(l => l.id === value[0]);
  const summary = value.length > 1 ? `${value.length} etiquetas`
    : value.length ? first?.name ?? "Etiqueta indisponível" : "Todas as etiquetas";
  return (
    <>
      <button type="button" className={styles.labelTrigger} data-active={value.length > 0}
        aria-haspopup="dialog" aria-expanded={open} title={summary} onClick={() => setOpen(true)}>
        <Tags size={16} aria-hidden />
        <span className="sr-only">Filtrar por etiquetas. </span>
        <span className="truncate">{summary}</span>
        <ChevronDown size={15} aria-hidden />
      </button>
      {open && <LabelPicker data={data} value={value} onChange={onChange} close={() => setOpen(false)} />}
    </>
  );
}

function LabelPicker({ data, value, onChange, close }: FilterProps & { close: () => void }) {
  const [ids, setIds] = useState(value);
  const [query, search] = useState("");
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const visible = data.labels.filter(l => matchesQuery(query, { text: [l.name, l.category] }));
  const missing = ids.some(id => !data.labels.some(l => l.id === id));
  const saved = data.views.some(v => v.name === name.trim());
  function apply(next: string[]) {
    onChange(next);
    close();
  }
  async function save(remove: boolean) {
    setNotice("");
    if (await data.post({ op: "view", name: name.trim(), labels: remove ? [] : ids })) {
      setNotice(remove ? "Segmento excluído." : "Segmento salvo.");
      if (remove) setName("");
    }
  }
  return (
    <CrmDialog compact title="Filtrar por etiquetas" icon={Tags} onClose={close} busy={data.busy}
      description={data.labels.length ? "Exibir contatos que tenham todas as etiquetas selecionadas." : undefined}
      footer={<>
        <Button type="button" variant="ghost" className="mr-auto" disabled={data.busy || (!ids.length && !value.length)}
          onClick={() => apply([])}>Limpar etiquetas</Button>
        <Button type="button" disabled={data.busy || missing} onClick={() => apply(ids)}>
          Aplicar filtro{ids.length ? ` (${ids.length})` : ""}
        </Button>
      </>}>
      <div className="space-y-3 text-sm">
        {data.views.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Segmentos salvos">
            {data.views.map(v => (
              <Button type="button" size="sm" variant="outline" className="max-w-full" key={v.name}
                onClick={() => { setIds(v.labels); setName(v.name); search(""); setNotice(""); }}>
                <span className="truncate">{v.name}</span>
              </Button>
            ))}
          </div>
        )}
        {data.labels.length > 0 && (
          <div className={styles.search}>
            <Search size={16} aria-hidden />
            <Input type="search" value={query} aria-label="Buscar etiqueta" placeholder="Buscar etiqueta ou categoria"
              onChange={e => search(e.target.value)} />
          </div>
        )}
        {visible.length > 0 ? (
          <div className={styles.labelOptions} role="group" aria-label="Etiquetas disponíveis">
            {visible.map(l => {
              const active = ids.includes(l.id);
              return (
                <label key={l.id}>
                  <input type="checkbox" checked={active} className="accent-primary"
                    disabled={!active && ids.length >= limit}
                    onChange={() => {setIds(active ? ids.filter(id => id !== l.id) : [...ids, l.id]); setNotice("");}} />
                  <LabelChip label={l} />
                  <small className="truncate text-muted-foreground">{l.category}</small>
                </label>
              );
            })}
          </div>
        ) : !data.error && <p className="text-muted-foreground">{query ? "Nenhuma etiqueta encontrada." : "Nenhuma etiqueta cadastrada."}</p>}
        {missing && <p role="status">Há etiquetas indisponíveis. <button type="button" className="font-semibold text-brand-text"
          onClick={() => setIds(ids.filter(id => data.labels.some(l => l.id === id)))}>Retirar da seleção</button></p>}
        {ids.length >= limit && <p role="status">Selecione até {limit} etiquetas.</p>}
        {data.edit && (ids.length > 0 || name) && (
          <details>
            <summary className="cursor-pointer font-semibold text-brand-text">{saved ? "Editar segmento" : "Salvar como segmento"}</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              <Input value={name} maxLength={48} placeholder="Nome do segmento" aria-label="Nome do segmento"
                onChange={e => {setName(e.target.value); setNotice("");}} />
              <Button type="button" size="sm" disabled={!name.trim() || !ids.length || missing || data.busy}
                onClick={() => save(false)}>Salvar segmento</Button>
              {saved && <Button type="button" size="sm" variant="outline" disabled={data.busy}
                onClick={() => save(true)}>Excluir segmento</Button>}
            </div>
          </details>
        )}
        {notice && <p role="status">{notice}</p>}
        {data.error && <p role="alert" className="text-danger-text">{data.error}</p>}
        {data.admin && <Link className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-text" href="/settings/etiquetas">
          Gerenciar etiquetas <ArrowRight size={14} aria-hidden />
        </Link>}
      </div>
    </CrmDialog>
  );
}

export function BulkLabels({ data, ids, clear, onApplied }: {
  data: Data; ids: string[]; clear: () => void; onApplied: () => void;
}) {
  const [label, pick] = useState("");
  return (
    <div className={styles.bulk} role="group" aria-label="Etiquetas em lote">
      <Tags size={16} aria-hidden />
      <strong>{ids.length === 1 ? "1 contato selecionado" : `${ids.length} contatos selecionados`}</strong>
      <LabelFilter data={data} value={label} onChange={pick} all="Selecionar etiqueta" />
      {[true, false].map(add => (
        <Button type="button" key={String(add)} size="sm" variant="outline"
          disabled={!label || data.busy || !data.labels.some(l => l.id === label)}
          onClick={async () => {if (await data.post({op: "apply", contacts: ids, id: label, add})) onApplied();}}>
          {add ? "Aplicar" : "Remover"}
        </Button>
      ))}
      <Button type="button" size="icon" variant="ghost" className="ml-auto size-8" aria-label="Desmarcar contatos"
        disabled={data.busy} onClick={clear}><X size={16} /></Button>
      {data.error && <p className="w-full text-danger-text" role="alert">{data.error}</p>}
    </div>
  );
}

