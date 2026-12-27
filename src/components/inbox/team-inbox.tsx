"use client";

import Link from "next/link";
import { ArrowLeft, LockKeyhole, MessageCircle, Search } from "lucide-react";
import { useRef, useState } from "react";
import { ContactAvatar } from "@/components/avatar";
import { buttonVariants } from "@/components/ui/button";
import { searchPeers, type TeamPeer } from "@/lib/team-messages";
import { cn } from "@/lib/utils";
import { formatTime } from "./helpers";
import styles from "./conversation-list.module.css";
import view from "./inbox-layout.module.css";
import { useInboxViewport } from "./inbox-view";
import { useTeamFeed } from "./team-feed";
import { TeamThread, type Draft } from "./team-thread";

export function TeamInbox({ canSend }: { canSend: boolean }) {
  const { data: peers, error, revision, refresh } = useTeamFeed<TeamPeer[]>("");
  const [query, setQuery] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [selected, setSelected] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const search = useRef<HTMLInputElement>(null);
  const peer = peers?.find(person => person.id === selected);
  const root = useInboxViewport(peer?.id ?? null);
  const rows = searchPeers(peers ?? [], query, onlyUnread);
  const unread = peers?.filter(person => person.unread > 0).length ?? 0;

  function back() {
    const row = root.current?.querySelector<HTMLElement>('button[aria-current="true"]');
    setSelected("");
    requestAnimationFrame(() => (row ?? search.current)?.focus({ preventScroll: true }));
  }

  return (
    <div ref={root} data-thread={peer ? "open" : undefined} data-compact="false" className={cn("wp-inbox", view.workspace)}>
      <div className={view.top}>
        <div>
          <h1>Equipe</h1>
          <p><LockKeyhole size={13} aria-hidden /> Conversas privadas</p>
        </div>
        <Link href="/inbox" className={cn(buttonVariants({ variant: "outline" }), "max-sm:px-2.5")}
          aria-label="Voltar para a Caixa de entrada">
          <ArrowLeft size={16} aria-hidden />
          <span className="max-[390px]:sr-only">Caixa de entrada</span>
        </Link>
      </div>
      <div className={view.columns}>
        <section aria-label="Membros da equipe" className={view.list}>
          <div className={styles.list}>
            <div className={styles.header}>
              <div className={styles.masthead}>
                <h2>Pessoas</h2>
                {peers && <span className={styles.total}>{peers.length}</span>}
              </div>
              <label className={styles.search}>
                <Search size={16} className="shrink-0 text-text-3" aria-hidden />
                <input ref={search} type="search" value={query} onChange={event => setQuery(event.target.value)}
                  placeholder="Buscar na equipe" aria-label="Buscar na equipe" className="min-w-0 flex-1 bg-transparent outline-none" />
              </label>
              <div className={cn(styles.tabs, "border-b")} role="group" aria-label="Filtrar pessoas">
                <button aria-pressed={!onlyUnread} className={cn(styles.tab, "flex-1 aria-pressed:!border-current aria-pressed:!text-brand-text")}
                  onClick={() => setOnlyUnread(false)}>Todas</button>
                <button aria-pressed={onlyUnread} className={cn(styles.tab, "flex-1 aria-pressed:!border-current aria-pressed:!text-brand-text")}
                  onClick={() => setOnlyUnread(true)}>Não lidas <span className={styles.tabCount}>{unread}</span></button>
              </div>
            </div>
            <div className={styles.tabPanel}>
              {error && <p role="alert" className="p-4 text-sm text-danger-text">
                {error} <button onClick={refresh} className="underline">Tentar de novo</button>
              </p>}
              {!error && !rows.length && <p role="status" className="p-4 text-sm text-text-2">
                {!peers ? "Carregando equipe…" : !peers.length ? "Ainda não há outros membros com acesso à Caixa de entrada."
                  : query.trim() ? "Nenhuma pessoa encontrada." : "Você está em dia com a equipe."}
              </p>}
              <ul className={styles.rows}>
                {rows.map(person => {
                  const draft = drafts[person.id]?.text.trim();
                  return (
                    <li key={person.id}>
                      <button className={styles.row} aria-current={peer?.id === person.id || undefined}
                        data-unread={person.unread > 0 || undefined} onClick={() => setSelected(person.id)}>
                        <span className={styles.chatAvatar}>
                          <ContactAvatar seed={person.id} name={person.name} src={person.photo} />
                        </span>
                        <span className={styles.chatContent}>
                          <span className={styles.chatTitle}>
                            <span className={styles.chatName}>{person.name}</span>
                            {person.last && <time dateTime={person.last.sentAt}>{formatTime(person.last.sentAt)}</time>}
                          </span>
                          <span className={styles.previewLine}>
                            <span className={styles.chatPreview}>
                              {draft ? <><b className="text-brand-text">Rascunho</b> · {draft}</>
                                : person.last ? <>{person.last.mine && "Você · "}{person.last.text}</>
                                : canSend ? "Iniciar conversa" : "Sem mensagens"}
                            </span>
                            {person.unread > 0 && <span className={styles.unreadCount}>{person.unread}<span className="sr-only"> não lidas</span></span>}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>
        <section className={view.chat} aria-label="Conversa privada">
          {peer ? (
            <TeamThread key={peer.id} peer={peer} revision={revision} refresh={refresh} back={back}
              canSend={canSend} draft={drafts[peer.id]}
              setDraft={(draft, expected) => setDrafts(current =>
                expected && current[peer.id]?.clientId !== expected ? current : { ...current, [peer.id]: draft }
              )} />
          ) : (
            <div className="m-auto flex max-w-sm flex-col items-center gap-2 p-6 text-center">
              <MessageCircle size={34} strokeWidth={1.6} className="mb-2 text-brand-text" aria-hidden />
              <h2 className="font-semibold">{selected ? "Conversa indisponível" : "Conversar com a equipe"}</h2>
              <p className="text-sm text-text-2">Escolha uma pessoa na lista. Só vocês dois podem ler as mensagens aqui no CRM.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
