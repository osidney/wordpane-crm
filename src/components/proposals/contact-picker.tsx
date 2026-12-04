"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ContactRound, Search, UserPlus, X } from "lucide-react";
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
      <button type="button" className={shared.iconBtn} aria-label="Página anterior" disabled={data.pagination.page <= 1} onClick={() => setPage(data.pagination.page - 1)}><ChevronLeft size={16}/></button>
      <span>Página {data.pagination.page} de {data.pagination.pages}</span>
      <button type="button" className={shared.iconBtn} aria-label="Próxima página" disabled={data.pagination.page >= data.pagination.pages} onClick={() => setPage(data.pagination.page + 1)}><ChevronRight size={16}/></button>
    </nav>}
  </>;
}

export function ContactPicker({ onSelect, onCreate }: { onSelect: (id: string) => void; onCreate: () => void }) {
  const [query, setQuery] = useState("");
  const [browse, setBrowse] = useState(false);
  const [directoryQuery, setDirectoryQuery] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element || !browse) return;
    element.showModal();
    searchInput.current?.focus();
    return () => { if (element.open) element.close(); };
  }, [browse]);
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
    {browse && <dialog ref={dialog} aria-labelledby="proposal-directory-title" className={styles.dialog}
      onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); setBrowse(false); } }}
      onCancel={() => setBrowse(false)} onClick={e => { if (e.target === e.currentTarget) setBrowse(false); }}>
      <div className={styles.dialogBody}>
        <header className={styles.dialogHeader}>
          <h3 id="proposal-directory-title">Localizar contato</h3>
          <button type="button" aria-label="Fechar diretório de contatos" className={shared.iconBtn} onClick={() => setBrowse(false)}><X size={17}/></button>
        </header>
        <input ref={searchInput} type="search" aria-label="Buscar no diretório" placeholder="Buscar por nome ou telefone" value={directoryQuery}
          onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
          onChange={e => setDirectoryQuery(e.target.value)} />
        <ContactResults key={directoryTerm} query={directoryTerm} onSelect={onSelect}/>
      </div>
    </dialog>}
  </div>;
}
