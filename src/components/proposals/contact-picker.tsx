"use client";

import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState } from "react";
import { ChevronRight, ContactRound, Search, UserPlus } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useData } from "@/components/prospecting/common";
import { formatPhone } from "@/lib/utils";
import shared from "./proposals.module.css";
import styles from "./contact-picker.module.css";

type Directory = {
  contacts: { id: string; name: string; phone: string | null; accountName?: string }[];
  pagination: { page: number; pages: number; total: number };
};

function ContactResults({ query, onSelect }: { query: string; onSelect: (id: string) => void }) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const { data, error } = useData<Directory>("/api/contacts?page=" + page + "&q=" + encodeURIComponent(query), retry);
  if (error) return <div role="alert" className={styles.state}>{error} <button type="button" className={shared.secondary} onClick={() => setRetry(n => n + 1)}>Tentar novamente</button></div>;
  if (!data) return <p role="status" className={styles.state}>Carregando contatos…</p>;
  if (!data.contacts.length) return <p role="status" className={styles.state}>{query ? "Nenhum contato encontrado para esta busca." : "Nenhum contato cadastrado."}</p>;
  return <>
    <ul className={styles.results} aria-label="Contatos disponíveis">
      {data.contacts.map(contact => (
        <li key={contact.id}>
          <button type="button" onClick={() => onSelect(contact.id)}>
            <span className={styles.avatar} aria-hidden="true"><ContactRound size={16} /></span>
            <span className={styles.identity}>
              <strong>{contact.name || contact.phone || "Contato sem nome"}</strong>
              <small>{[contact.phone && formatPhone(contact.phone), contact.accountName].filter(Boolean).join(" · ")}</small>
            </span>
            <ChevronRight aria-hidden="true" size={16} />
          </button>
        </li>
      ))}
    </ul>
    {data.pagination.pages > 1 && <nav aria-label="Paginação de contatos" className={styles.pages}>
      <PageControls page={data.pagination.page} pages={data.pagination.pages}
        previous={<button type="button" className={shared.iconBtn} aria-label="Página anterior" disabled={data.pagination.page <= 1} onClick={() => setPage(data.pagination.page - 1)}><PageLeft aria-hidden/><span>Anterior</span></button>}
        next={<button type="button" className={shared.iconBtn} aria-label="Próxima página" disabled={data.pagination.page >= data.pagination.pages} onClick={() => setPage(data.pagination.page + 1)}><span>Próxima</span><PageRight aria-hidden/></button>} />
    </nav>}
  </>;
}

export function ContactPicker({ onSelect, onCreate }: { onSelect: (id: string) => void; onCreate: () => void }) {
  const [query, setQuery] = useState("");
  const [browse, setBrowse] = useState(false);
  const [directoryQuery, setDirectoryQuery] = useState("");
  const term = query.trim();
  const directoryTerm = directoryQuery.trim();
  return <div className={styles.picker}>
    <div className={styles.controls}>
      <input type="search" value={query} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
        placeholder="Buscar nome ou telefone" aria-label="Buscar contato" />
      <button type="button" className={shared.secondary} aria-haspopup="dialog" onClick={() => { setDirectoryQuery(query); setBrowse(true); }}>
        <Search size={15} /> Localizar contato
      </button>
      <button type="button" className={shared.secondary} onClick={onCreate}><UserPlus size={15}/> Cadastrar contato</button>
    </div>
    {!browse && term && <ContactResults key={term} query={term} onSelect={onSelect} />}
    {browse && <CrmDialog title="Localizar contato" icon={ContactRound} closeLabel="Fechar diretório de contatos" onClose={() => setBrowse(false)}>
      <div className={styles.dialogBody}>
        <input type="search" data-dialog-autofocus aria-label="Buscar no diretório" placeholder="Buscar por nome ou telefone" value={directoryQuery}
          onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
          onChange={e => setDirectoryQuery(e.target.value)} />
        <ContactResults key={directoryTerm} query={directoryTerm} onSelect={(id) => { setBrowse(false); onSelect(id); }}/>
      </div>
    </CrmDialog>}
  </div>;
}
