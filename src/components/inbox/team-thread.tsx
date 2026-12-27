"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, CheckCheck, ChevronLeft, ChevronRight, LockKeyhole, Send, UsersRound } from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { cn } from "@/lib/utils";
import {
  mergeTeamMessages, TEAM_PAGE_SIZE, TEAM_TEXT_LIMIT, type TeamHistory, type TeamMessage, type TeamTarget,
} from "@/lib/team-messages";
import { chatHeader, chatSurface } from "./chat-layout";
import { LinkedText } from "./linked-text";
import { changeTeam, requestTeam, TeamRequestError } from "./team-feed";

export type Draft = { text: string; clientId?: string };
type Props = {
  peer: TeamTarget;
  revision: number;
  refresh: () => void;
  back: () => void;
  canSend: boolean;
  covered: boolean;
  draft?: Draft;
  setDraft: (next: Draft, expected?: string) => void;
};

const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const date = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric" });

export function TeamThread({ peer, revision, refresh, back, canSend, covered, draft, setDraft }: Props) {
  const [history, setHistory] = useState<TeamHistory>();
  const [error, setError] = useState("");
  const [sendError, setSendError] = useState("");
  const [busy, setBusy] = useState(false);
  const [paging, setPaging] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const anchor = useRef<number | null>(null);
  const text = draft?.text ?? "";
  const isGroup = "members" in peer;
  const targetKey = isGroup ? "group" : "peer";
  const query = "?" + targetKey + "=" + encodeURIComponent(peer.id);

  useEffect(() => {
    const controller = new AbortController();
    requestTeam<TeamHistory>(query, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        setError("");
        setHistory(old => {
          const last = old?.messages.at(-1);
          // Após um longo período offline pode haver mais de uma página nova.
          if (!old || (result.more && !result.messages.some(item => item.id === last?.id))) return result;
          return { messages: mergeTeamMessages(old.messages, result.messages), more: old.more };
        });
      })
      .catch(reason => {
        if (controller.signal.aborted) return;
        if (reason instanceof TeamRequestError && reason.status < 500) setHistory(undefined);
        setError(reason instanceof TeamRequestError ? reason.message : "Verifique sua conexão.");
      });
    return () => controller.abort();
  }, [query, revision]);

  const lastId = history?.messages.at(-1)?.id;
  const firstId = history?.messages[0]?.id;
  useLayoutEffect(() => {
    const element = scroll.current;
    if (!element) return;
    if (anchor.current !== null) {
      element.scrollTop = element.scrollHeight - anchor.current;
      anchor.current = null;
    } else if (follow.current) element.scrollTop = element.scrollHeight;
  }, [lastId, firstId]);

  async function loadOlder() {
    if (!firstId || paging) return;
    setPaging(true);
    try {
      const older = await requestTeam<TeamHistory>(query + "&before=" + firstId);
      const element = scroll.current;
      if (element && older.messages.length) anchor.current = element.scrollHeight - element.scrollTop;
      setHistory(old => old && { messages: mergeTeamMessages(old.messages, older.messages), more: older.more });
    } catch {
      setError("Não foi possível carregar as mensagens anteriores.");
    } finally {
      setPaging(false);
    }
  }

  // Só confirma mensagens recebidas que realmente ficaram visíveis nesta aba.
  useEffect(() => {
    const root = scroll.current;
    if (!root || !history || covered || showMembers || document.hidden) return;
    const targets = root.querySelectorAll<HTMLElement>("[data-unread-id]");
    if (!targets.length) return;
    const observer = new IntersectionObserver(entries => {
      if (document.hidden) return;
      const ids: number[] = [];
      for (const item of entries) {
        if (!item.isIntersecting || item.intersectionRect.height <= 0) continue;
        ids.push(Number(item.target.getAttribute("data-unread-id")));
        observer.unobserve(item.target);
      }
      for (let i = 0; i < ids.length; i += TEAM_PAGE_SIZE) {
        const batch = ids.slice(i, i + TEAM_PAGE_SIZE);
        void changeTeam<number>("PATCH", { [targetKey]: peer.id, ids: batch })
          .then(() => setHistory(old => old && ({
            ...old, messages: old.messages.map(item => batch.includes(item.id) ? { ...item, read: true } : item),
          })))
          .catch(() => setError("Leitura ainda não confirmada."));
      }
    }, { root, threshold: [0, 0.01] });
    targets.forEach(target => observer.observe(target));
    return () => observer.disconnect();
  }, [history, peer.id, targetKey, showMembers, covered]);

  async function send() {
    if (!text.trim() || !canSend || busy || !history) return;
    const clientId = draft?.clientId ?? crypto.randomUUID();
    setDraft({ text, clientId });
    setBusy(true);
    setSendError("");
    try {
      const sent = await changeTeam<TeamMessage>("POST", { [targetKey]: peer.id, text, clientId });
      follow.current = true;
      setHistory(old => old && { ...old, messages: mergeTeamMessages(old.messages, [sent]) });
      // Outra conversa pode ter sido aberta e este rascunho alterado durante o envio.
      setDraft({ text: "" }, clientId);
      refresh();
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    } catch (reason) {
      setSendError(reason instanceof TeamRequestError && reason.status < 500
        ? reason.message : "Envio não confirmado. Tente novamente com o mesmo texto.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className={chatHeader}>
        <button onClick={back} className="crm-band-button mr-1 grid size-9 shrink-0 place-items-center rounded-lg"
          aria-label="Voltar para a equipe"><ChevronLeft size={20} /></button>
        {isGroup ? (
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-text" aria-hidden>
            <UsersRound size={19} />
          </span>
        ) : <ContactAvatar name={peer.name} seed={peer.id} src={peer.photo} />}
        <div className="ml-2 min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold" title={peer.name}>{peer.name}</h2>
          {isGroup ? (
            <button type="button" aria-haspopup="dialog" onClick={() => setShowMembers(true)}
              className="inline-flex min-h-6 items-center gap-1 rounded text-xs font-medium text-brand-text hover:underline focus-visible:outline-ring">
              {peer.members.length} {peer.members.length === 1 ? "participante" : "participantes"}
              <ChevronRight size={13} aria-hidden />
            </button>
          ) : <p className="flex items-center gap-1 text-xs text-text-2"><LockKeyhole size={12} /> Conversa privada</p>}
        </div>
      </header>
      {isGroup && showMembers && (
        <CrmDialog title="Participantes do grupo" description={peer.name} icon={UsersRound} compact onClose={() => setShowMembers(false)}>
          <ul className="divide-y">
            {peer.members.map(member => (
              <li key={member.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <ContactAvatar name={member.name} seed={member.id} src={member.photo} />
                <span className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{member.name}</span>
              </li>
            ))}
          </ul>
        </CrmDialog>
      )}
      <div className={chatSurface}>
        <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 md:px-6"
          onScroll={event => {
            const el = event.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}>
          {history?.more && <div className="mb-2 text-center">
            <Button size="sm" variant="outline" disabled={paging} onClick={loadOlder}>
              {paging ? "Carregando…" : "Ver mensagens anteriores"}
            </Button>
          </div>}
          {!error && !history?.messages.length && <p className="mx-auto mt-4 w-fit max-w-sm rounded-xl bg-card p-3 text-center text-sm text-text-2">
            {!history ? "Carregando conversa…" : canSend ? "Envie a primeira mensagem para iniciar a conversa." : "Ainda não há mensagens."}
          </p>}
          <div role="log" aria-label="Mensagens" className="flex flex-col gap-2">
            {history?.messages.map((item, index, all) => {
              const sent = new Date(item.sentAt);
              const prev = all[index - 1];
              return (
                <div key={item.id} className="flex flex-col">
                  {(!prev || date.format(new Date(prev.sentAt)) !== date.format(sent)) &&
                    <time dateTime={item.sentAt} className="mx-auto my-3 rounded-full bg-card px-3 py-1 text-xs text-text-2 shadow-sm">{date.format(sent)}</time>}
                  <div data-unread-id={!item.mine && !item.read ? item.id : undefined}
                    className={cn("max-w-[88%] rounded-[18px] border px-3.5 pb-1.5 pt-2 text-[13.5px] leading-[1.45] shadow-sm sm:max-w-[74%]",
                      item.mine ? "burbuja-out self-end rounded-tr-[5px] border-bubble-out-border bg-bubble-out"
                        : "burbuja-in self-start rounded-tl-[5px] border-bubble-in-border bg-bubble-in")}>
                    {isGroup && !item.mine ? (
                      <span className="mb-0.5 block text-xs font-semibold text-brand-text [overflow-wrap:anywhere]">
                        {item.senderName || "Participante"}
                      </span>
                    ) : <span className="sr-only">{item.mine ? "Você" : peer.name} · </span>}
                    <span className="whitespace-pre-wrap [overflow-wrap:anywhere]"><LinkedText text={item.text} /></span>
                    <span className="float-right ml-3 mt-1.5 inline-flex items-center gap-1 text-[11px] text-text-3">
                      <time dateTime={item.sentAt}>{time.format(sent)}</time>
                      {item.mine && (!isGroup && item.read ? <CheckCheck size={15} aria-label="Lida" className="text-brand-text" />
                        : <Check size={15} aria-label="Enviada" />)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {error && <p role="alert" className="bg-card p-2 text-center text-sm text-danger-text">
          {error} <button onClick={refresh} className="underline">Tentar de novo</button>
        </p>}
        {canSend ? (
          <form onSubmit={event => { event.preventDefault(); void send(); }}
            className="crm-mobile-editor m-2 rounded-2xl border bg-card p-2 shadow-sm sm:m-3">
            {sendError && <p role="alert" className="p-2 text-sm text-danger-text">{sendError}</p>}
            <div className="flex items-end gap-2">
              <textarea ref={input} rows={2} className="min-w-0 flex-1 resize-none rounded-lg bg-transparent px-2 py-1 text-sm focus-visible:outline-ring"
                aria-label={(isGroup ? "Mensagem para o grupo " : "Mensagem privada para ") + peer.name}
                placeholder={isGroup ? "Escreva uma mensagem para o grupo…" : "Escreva uma mensagem privada…"}
                value={text} maxLength={TEAM_TEXT_LIMIT} readOnly={busy} disabled={!history}
                onChange={event => { setDraft({ text: event.target.value }); setSendError(""); }}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void send();
                  }
                }} />
              <Button size="icon" type="submit" className="size-10 shrink-0 rounded-xl" aria-label="Enviar mensagem"
                disabled={!text.trim() || !history || busy}><Send size={18} /></Button>
            </div>
          </form>
        ) : <p className="bg-card p-4 text-center text-sm text-text-2">Seu acesso à Caixa de entrada é somente para leitura.</p>}
      </div>
    </>
  );
}
