"use client";

import { ArrowLeft, Headset, Inbox, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { ContactAvatar } from "@/components/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import styles from "./conversation-list.module.css";
import { formatTime } from "./helpers";
import view from "./inbox-layout.module.css";
import { useInboxViewport } from "./inbox-view";
import { SupportPages, SupportStatus } from "./support-controls";
import { useSupportFeed, type Queue, type Ticket } from "./support-feed";
import { SupportThread, type SupportDraft } from "./support-thread";
import team from "./team-inbox.module.css";

const tabs = { all: "Todos", open: "Abertos", waiting_customer: "Aguardando" };
type Filter = "all" | Ticket["status"];

export function SupportInbox() {
  // Uma perda de acesso no chamado também invalida a fila, as confirmações e os rascunhos.
  const [revision, setRevision] = useState(0);
  const reset = useCallback(() => setRevision(value => value + 1), []);
  return <SupportQueue key={revision} reset={reset} />;
}

function SupportQueue({ reset }: { reset: () => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, SupportDraft>>({});
  const [notice, setNotice] = useState("");
  const root = useInboxViewport(selected);
  const clear = useCallback(() => {
    setSelected(null);
    setDrafts({});
    setNotice("");
  }, []);
  const { data, error, refresh } = useSupportFeed<Queue>(
    "?page=" + page + (filter === "all" ? "" : "&status=" + filter), clear,
  );

  function select(ticket: string | null) {
    setSelected(ticket);
    setNotice("");
  }
  function changePage(next: number) {
    select(null);
    setPage(next);
  }
  function updateDraft(id: string, draft?: SupportDraft) {
    setDrafts(prev => {
      const next = { ...prev };
      if (draft?.text) next[id] = draft;
      else delete next[id];
      return next;
    });
  }
  return (
    <div ref={root} data-thread={selected ? "open" : undefined} data-compact="false" className={cn("wp-inbox", view.workspace)}>
      <div className={view.top}>
        <div>
          <h1>Suporte WordPane</h1>
          <p><Headset size={14} aria-hidden /> Área de clientes</p>
        </div>
        <Link href="/inbox" className={cn(buttonVariants({ variant: "outline" }), "max-sm:px-2.5")}
          aria-label="Voltar para a Caixa de entrada">
          <ArrowLeft size={16} aria-hidden />
          <span className="max-sm:sr-only">Caixa de entrada</span>
        </Link>
      </div>
      <div className={view.columns}>
        <section aria-label="Fila de chamados" className={cn(view.list, team.sidebar)}>
          <div className={styles.list}>
            <div className={styles.header}>
              <div className={styles.masthead}>
                <h2>Chamados</h2>
                {data && <span className={styles.total}>{data.total}</span>}
                <Button size="icon" variant="ghost" className="ml-auto" onClick={refresh} aria-label="Atualizar chamados">
                  <RefreshCw size={15} aria-hidden />
                </Button>
              </div>
              <div className={cn(styles.tabs, team.tabs, "border-b")} role="group" aria-label="Filtrar chamados">
                {(Object.keys(tabs) as Filter[]).map(key =>
                  <button key={key} className={styles.tab} aria-pressed={filter === key}
                    onClick={() => { setFilter(key); changePage(1); }}>{tabs[key]}</button>)}
              </div>
            </div>
            <div className={styles.tabPanel} key={filter + page}>
              {error && <p role="alert" className="p-4 text-sm text-danger-text">
                {error} <button onClick={refresh} className="underline">Tentar de novo</button>
              </p>}
              {notice && data && <p role="status" className="m-3 rounded-lg bg-brand-tint p-3 text-sm text-brand-text">{notice}</p>}
              {!error && !data?.items.length && <p role="status" className="p-4 text-sm text-text-2">
                {!data ? "Carregando chamados…" : filter === "all" ? "Nenhum chamado pendente." : "Nenhum chamado neste filtro."}
              </p>}
              <ul className={styles.rows}>
                {data?.items.map(row => (
                  <li key={row.id}>
                    <button className={styles.row} aria-current={selected === row.id || undefined} onClick={() => select(row.id)}>
                      <span className={styles.chatAvatar}><ContactAvatar seed={row.company} name={row.company} /></span>
                      <span className={styles.chatContent}>
                        <span className={styles.chatTitle}>
                          <span className={styles.chatName}>{row.company}</span>
                          <time dateTime={row.updatedAt}>{formatTime(row.updatedAt)}</time>
                        </span>
                        <span className={styles.previewLine}>
                          <span className={styles.chatPreview}>{row.title}</span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-2">
                          <SupportStatus status={row.status} />
                          {drafts[row.id]?.text.trim() && <span className="text-xs font-medium text-brand-text">Rascunho</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            {data && <SupportPages page={data.page} total={data.total} onChange={changePage} />}
          </div>
        </section>
        <section className={view.chat} aria-label="Detalhes do chamado">
          {selected ? (
            <SupportThread key={selected} ticket={selected} draft={drafts[selected]} setDraft={draft => updateDraft(selected, draft)}
              back={() => select(null)} canReply={data?.canReply === true} reset={reset} refreshList={refresh}
              onClosed={() => {
                select(null);
                setNotice("Chamado encerrado.");
                if (page > 1 && data?.items.length === 1) setPage(page - 1);
                else refresh();
              }} />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <span className={team.symbol}><Inbox size={30} aria-hidden /></span>
              <h2 className="font-semibold">Suporte ao cliente</h2>
              <p className="mt-2 max-w-sm text-sm text-text-2">
                {data?.canReply ? "Escolha um chamado para responder na área de clientes."
                  : "Selecione um chamado para consultar o histórico de atendimento."}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
