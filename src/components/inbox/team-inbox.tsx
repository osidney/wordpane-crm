"use client";

import Link from "next/link";
import { ArrowLeft, LockKeyhole, MessageCircle, Plus, Search, UsersRound } from "lucide-react";
import { useRef, useState } from "react";
import { ContactAvatar } from "@/components/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { searchPeers, type TeamTarget, type TeamWorkspace } from "@/lib/team-messages";
import type { Teammate } from "@/lib/work-queue";
import { cn } from "@/lib/utils";
import { formatTime } from "./helpers";
import styles from "./conversation-list.module.css";
import view from "./inbox-layout.module.css";
import team from "./team-inbox.module.css";
import { useInboxViewport } from "./inbox-view";
import { useTeamFeed } from "./team-feed";
import { InviteTeammates, TeamGroupDialog } from "./team-group-dialog";
import { TeamThread, type Draft } from "./team-thread";

const tabs = { recent: "Todas", unread: "Não lidas", people: "Pessoas", groups: "Grupos" };
type Tab = keyof typeof tabs;
type Row = TeamTarget | (Teammate & { reason: string });

function keyOf(row: Row) {
  return ("members" in row ? "group:" : "peer:") + row.id;
}

function latest(row: TeamTarget) {
  return row.last?.sentAt ?? ("members" in row ? row.createdAt : "");
}

function preview(row: Row, canSend: boolean) {
  if ("reason" in row) return row.reason;
  if (row.last) {
    const author = row.last.mine ? "Você" : "senderName" in row.last ? row.last.senderName : "";
    return (author ? author + " · " : "") + row.last.text;
  }
  if ("members" in row) return row.members.length === 1 ? "1 participante" : row.members.length + " participantes";
  return canSend ? "Iniciar conversa" : "Sem mensagens";
}

export function TeamInbox({ canSend, canInvite }: { canSend: boolean; canInvite: boolean }) {
  const { data, error, revision, refresh } = useTeamFeed<TeamWorkspace>("?workspace=1");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Tab>();
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const search = useRef<HTMLInputElement>(null);
  const peers = data?.peers ?? [];
  const groups = data?.groups ?? [];
  const targets: TeamTarget[] = [...peers, ...groups];
  const peer = targets.find(row => keyOf(row) === selected);
  const root = useInboxViewport(peer ? selected : null);
  const unread = targets.filter(row => row.unread > 0).length;
  const tab = filter ?? (targets.some(row => latest(row)) ? "recent" : "people");
  const directory: Row[] = data ? [
    { ...data.me, reason: "Você" },
    ...peers,
    ...data.unavailable.map(person => ({ ...person, reason: "Sem acesso à Caixa de entrada" })),
  ] : [];
  const rows: Row[] = tab === "people"
    ? searchPeers(directory, query).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    : searchPeers<TeamTarget>(tab === "groups" ? groups : targets, query, tab === "unread")
      .filter(row => latest(row) || query.trim() || drafts[keyOf(row)]?.text.trim())
      .sort((a, b) => latest(b).localeCompare(latest(a)));
  const alone = data && !peers.length;
  const empty = query.trim() ? "Nenhum resultado para esta busca."
    : tab === "unread" ? "Você está em dia com a equipe."
    : tab === "groups" ? "Você ainda não participa de nenhum grupo."
    : "Nenhuma conversa recente. Escolha um colega em Pessoas.";

  function switchTab(next: Tab) {
    setFilter(next);
    setQuery("");
  }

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
          <p><LockKeyhole size={13} aria-hidden /> Conversas internas</p>
        </div>
        <Link href="/inbox" className={cn(buttonVariants({ variant: "outline" }), "max-sm:px-2.5")}
          aria-label="Voltar para a Caixa de entrada">
          <ArrowLeft size={16} aria-hidden />
          <span className="max-[390px]:sr-only">Caixa de entrada</span>
        </Link>
      </div>
      <div className={view.columns}>
        <section aria-label="Membros da equipe" className={cn(view.list, team.sidebar)}>
          <div className={styles.list}>
            <div className={styles.header}>
              <div className={styles.masthead}>
                <h2>{tab === "people" || tab === "groups" ? tabs[tab] : "Conversas"}</h2>
                {data && <span className={styles.total}>{rows.length}</span>}
                {canSend && <Button size="sm" className="ml-auto" aria-haspopup="dialog" disabled={!data}
                  onClick={() => setCreating(true)}><Plus size={15} aria-hidden /> Novo grupo</Button>}
              </div>
              <label className={styles.search}>
                <Search size={16} className="shrink-0 text-text-3" aria-hidden />
                <input ref={search} type="search" value={query} onChange={event => { setFilter(tab); setQuery(event.target.value); }}
                  placeholder={tab === "groups" ? "Buscar grupo" : tab === "people" ? "Buscar pessoa" : "Buscar pessoas ou grupos"}
                  aria-label="Buscar na equipe" className="min-w-0 flex-1 bg-transparent outline-none" />
              </label>
              <div className={cn(styles.tabs, team.tabs, "border-b")} role="group" aria-label="Filtrar conversas">
                {(Object.keys(tabs) as Tab[]).map(key =>
                  <button key={key} aria-pressed={tab === key} className={styles.tab} onClick={() => switchTab(key)}>
                    {tabs[key]}
                    {key === "unread" && unread > 0 && <span className={styles.tabCount}>{unread > 99 ? "99+" : unread}</span>}
                  </button>
                )}
              </div>
            </div>
            <div className={styles.tabPanel} key={tab}>
              {error && <p role="alert" className="p-4 text-sm text-danger-text">
                {error} <button onClick={refresh} className="underline">Tentar de novo</button>
              </p>}
              {!error && !rows.length && <p role="status" className="p-4 text-sm text-text-2">
                {data ? empty : "Carregando equipe…"}
              </p>}
              <ul className={styles.rows}>
                {rows.map(row => {
                  const key = keyOf(row);
                  const available = !("reason" in row);
                  const draft = available && drafts[key]?.text.trim();
                  return (
                    <li key={key}>
                      <button className={cn(styles.row, !available && "pointer-events-none")} disabled={!available}
                        aria-current={available && selected === key || undefined}
                        data-unread={available && row.unread > 0 || undefined} onClick={() => { setFilter(tab); setSelected(key); }}>
                        <span className={styles.chatAvatar}>
                          {"members" in row
                            ? <span className={team.groupAvatar}><UsersRound size={21} aria-label="Grupo" /></span>
                            : <ContactAvatar seed={row.id} name={row.name} src={row.photo} />}
                        </span>
                        <span className={styles.chatContent}>
                          <span className={styles.chatTitle}>
                            <span className={styles.chatName}>{row.name}</span>
                            {available && row.last && <time dateTime={row.last.sentAt}>{formatTime(row.last.sentAt)}</time>}
                          </span>
                          <span className={styles.previewLine}>
                            <span className={styles.chatPreview}>
                              {draft ? <><b className="text-brand-text">Rascunho</b> · {draft}</> : preview(row, canSend)}
                            </span>
                            {available && row.unread > 0 && <span className={styles.unreadCount}>{row.unread}<span className="sr-only"> não lidas</span></span>}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {canInvite && tab === "people" && <div className="flex justify-center border-t p-3"><InviteTeammates /></div>}
            </div>
          </div>
        </section>
        <section className={view.chat} aria-label="Conversa da equipe">
          {peer ? (
            <TeamThread key={selected} peer={peer} revision={revision} refresh={refresh} back={back}
              canSend={canSend} covered={creating} draft={drafts[selected]}
              setDraft={(draft, expected) => setDrafts(current =>
                expected && current[selected]?.clientId !== expected ? current : { ...current, [selected]: draft }
              )} />
          ) : (
            <div className="m-auto flex max-w-md flex-col items-center gap-2 p-6 text-center">
              <div className={team.symbol}><MessageCircle size={34} strokeWidth={1.6} aria-hidden /></div>
              <h2 className="text-xl font-semibold tracking-tight">
                {alone ? "Traga sua equipe para a conversa" : "Converse com sua equipe"}
              </h2>
              <p className="text-sm leading-relaxed text-text-2">
                {alone ? "Para conversar ou criar um grupo, é preciso ter outro colega com acesso à Caixa de entrada."
                  : "Escolha uma pessoa para conversar em particular ou abra um grupo. Só os participantes podem ler as mensagens."}
              </p>
              {data && <div className="mt-3 flex flex-wrap justify-center gap-2">
                {alone && canInvite ? <InviteTeammates /> : <>
                  <Button onClick={() => { switchTab("people"); search.current?.focus(); }}>
                    <UsersRound size={16} aria-hidden /> Ver pessoas
                  </Button>
                  {canSend && !alone && <Button variant="outline" onClick={() => setCreating(true)} aria-haspopup="dialog">
                    <Plus size={16} aria-hidden /> Novo grupo
                  </Button>}
                </>}
              </div>}
            </div>
          )}
        </section>
      </div>
      {creating && data && canSend && <TeamGroupDialog peers={peers} canInvite={canInvite}
        onClose={() => setCreating(false)} onCreated={id => {
          setCreating(false);
          switchTab("groups");
          setSelected("group:" + id);
          refresh();
        }} />}
    </div>
  );
}
