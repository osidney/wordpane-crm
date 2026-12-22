"use client";
import { chatSurface } from "./chat-layout";

import { ArchiveAction } from "./archive-action";
import { ScheduledNotes } from "./scheduled-notes";
import { ChatAgenda } from "./chat-agenda";
import { EmailConversation } from "./email-conversation";
import { AvatarChannel } from "./avatar-channel";
import { brandForAccount, type BrandedChannel } from "@/components/channel-badge";
import { ContactAvatar } from "@/components/avatar";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, MessagesSquare, Settings2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Textarea } from "@/components/ui/textarea";
import {
  isEmailPlatform,
  type InboxAccount,
  type InboxPage,
  type ZernioMessage,
  type ZernioThread,
} from "@/lib/zernio-inbox";

function usePage<T>(query: string, revision: number, poll = false) {
  const [state, setState] = useState<{
    key: string;
    page?: InboxPage<T>;
    error?: string;
  }>();
  const key = query;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch("/api/zernio/inbox?" + query, {
          signal: controller.signal,
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok)
          throw new Error(data.error?.message ?? "Falha ao carregar.");
        setState({ key, page: data });
      } catch (e) {
        if (!controller.signal.aborted)
          setState({
            key,
            error: e instanceof Error ? e.message : "Falha de conexão.",
          });
      }
    }
    let busy = false;
    const refresh = async () => { if(busy) return; busy = true; try { await load(); } finally { busy = false; } };
    void refresh();
    const timer = poll ? setInterval(() => { if(document.visibilityState === "visible") void refresh(); }, 30000) : undefined;
    return () => { clearInterval(timer); controller.abort(); };
  }, [query, key, revision, poll]);
  return state?.key === key ? state : undefined;
}

function Paging({
  next,
  history,
  setHistory,
  label,
}: {
  next?: string | null;
  history: string[];
  setHistory: (value: string[]) => void;
  label: string;
}) {
  return (
    <div className="flex gap-2">
      {history.length > 0 && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setHistory(history.slice(0, -1))}
        >
          Voltar uma página
        </Button>
      )}
      {next && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setHistory([...history, next])}
        >
          {label}
        </Button>
      )}
    </div>
  );
}

export function Thread({
  assignment,
  agenda = false,
  onBack,
  onDeleted, onArchived,
  accountId,
  channel,
  thread,
  refreshList,
}: {
  assignment?: React.ReactNode;
  agenda?: boolean;
  onArchived?: () => void;
  onDeleted?: (dismissedAt: string) => void;
  onBack?: () => void;
  accountId: string;
  channel?: BrandedChannel;
  thread: ZernioThread;
  refreshList: () => void;
}) {
  const [history, setHistory] = useState<string[]>([]);
  const [revision, refresh] = useState(0);
  const [draft, setDraft] = useState("");
  const [key, setKey] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const query = new URLSearchParams({
    accountId,
    conversationId: thread.id,
    proof: thread.proof,
  });
  if (history.length) query.set("cursor", history[history.length - 1]!);
  const data = usePage<ZernioMessage>(query.toString(), revision, Boolean(thread.subject || onBack));
  const params = useSearchParams();
  const targetMessage = params.get("emailAccount") === accountId && params.get("emailThread") === thread.id ? params.get("emailMessage") : null;
  useEffect(() => {
    if (!targetMessage || !data?.page || data.page.items.some(m=>m.id===targetMessage)) return;
    const cursor = data.page.next;
    if (cursor && !history.includes(cursor)) setHistory(previous=>previous.includes(cursor)?previous:[...previous,cursor]);
  }, [targetMessage,data,history]);
  const missingTarget = targetMessage && data?.page && !data.page.items.some(m=>m.id===targetMessage)
    && (!data.page.next || history.includes(data.page.next));
  const eligible = data?.page?.items.filter(m=>m.canReply);
  const parent = eligible?.filter(m=>!m.outgoing).at(-1) ?? eligible?.at(-1);

  async function send() {
    if (!draft.trim() || sending) return;
    const requestId = key || crypto.randomUUID();
    setKey(requestId);
    setSending(true);
    setNotice("");
    try {
      const res = await fetch("/api/zernio/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId,
          conversationId: thread.id,
          proof: thread.proof,
          text: draft.trim(),
          requestId,
          parentId:parent?.id,
        }),
      });
      const body = await res.json();
      if (!res.ok)
        throw new Error(body.error?.message ?? "Falha ao enviar a mensagem.");
      setNotice("Resposta aceita pelo provedor.");
      setDraft("");
      setKey("");
      setHistory([]);
      refresh((n) => n + 1);
      refreshList();
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : "Envio sem confirmação. Atualize a conversa.",
      );
    } finally {
      setSending(false);
    }
  }
  if (assignment || (thread.subject && !channel)) return <EmailConversation accountId={accountId} thread={thread} items={data?.page?.items}
    actions={<>{assignment}{onArchived && <ArchiveAction archived={thread.archived} target={{accountId,thread}} onDone={onArchived}/>}</>}
    notes={agenda && <ScheduledNotes query={new URLSearchParams({accountId,thread:thread.id,proof:thread.proof}).toString()}/>}
    agendaAction={agenda && parent && <ChatAgenda key={JSON.stringify([accountId,thread.id])} target={{accountId,thread:thread.id,proof:thread.proof,parent:parent.id}} name={thread.name} onSent={()=>{refresh(n=>n+1);refreshList();}}/>}
    onDelete={onDeleted && (async () => {
      try {
        const res = await fetch("/api/zernio/inbox", { method: "DELETE", headers: {"Content-Type":"application/json"},
          body: JSON.stringify({ accountId, conversationId: thread.id, proof: thread.proof }) });
        const body = await res.json();
        if (!res.ok) return body.error?.message ?? "Falha ao excluir a conversa.";
        onDeleted(body.dismissedAt);
        return null;
      } catch { return "Falha de conexão. Atualize a lista e tente novamente."; }
    })}
    recipient={parent?.replyAddress || parent?.sender} draft={draft} sending={sending} error={data?.error} notice={missingTarget ? "A mensagem vinculada já não está disponível nesta conversa." : notice}
    onDraft={v=>{setDraft(v);setKey("");}} onSend={()=>void send()} onBack={onBack} onRefresh={()=>refresh(n=>n+1)}/>;
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-2" aria-label="Mensagens">
      <header className="crm-brand-band crm-band-actions flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2">
        <h2 className="flex min-w-0 items-center gap-3 font-bold">
          {onBack && <button onClick={onBack} aria-label="Voltar à caixa de entrada"><ArrowLeft size={18}/></button>}
          <AvatarChannel channel={channel}>
            <ContactAvatar name={thread.name} seed={thread.id} src={thread.picture} />
          </AvatarChannel>
          <span className="truncate">{thread.name}</span>
        </h2>
        <Button size="sm" variant="ghost" onClick={() => refresh((n) => n + 1)}>
          Atualizar
        </Button>
      </header>
      <div className={chatSurface}>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {data?.error && <p role="alert">{data.error}</p>}
          {!data && <p>Carregando mensagens…</p>}
          <Paging
            label="Mensagens anteriores"
            next={data?.page?.next}
            history={history}
            setHistory={setHistory}
          />
          <div className="space-y-2" aria-live="polite">
            {data?.page?.items.map((m) => (
              <div
                key={m.id}
                className={
                  "w-fit max-w-[85%] rounded-xl px-3 py-2 text-sm " +
                  (m.outgoing
                    ? "ml-auto bg-primary text-primary-foreground"
                    : "bg-muted")
                }
              >
                {m.sender && <p className="text-xs opacity-75">{m.sender}</p>}
                <p className="whitespace-pre-wrap break-words">{m.text}</p>
                <time dateTime={m.time} className="text-xs opacity-75">
                  {new Date(m.time).toLocaleString("pt-BR")}
                </time>
              </div>
            ))}
            {data?.page?.items.length === 0 && <p>Sem mensagens disponíveis.</p>}
          </div>
        </div>
        <form
          className="m-2 mt-0 shrink-0 space-y-2 rounded-xl border bg-card p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="text-sm font-semibold" htmlFor="zernio-reply">
            Resposta para {thread.name}
          </label>
          <Textarea
            id="zernio-reply"
            disabled={sending}
            value={draft}
            maxLength={10000}
            onChange={(e) => {
              setDraft(e.target.value);
              setKey("");
            }}
          />
          <Button disabled={!draft.trim() || sending || !data?.page}>
            Enviar resposta
          </Button>
          {notice && (
            <p role="alert" className="text-sm">
              {notice}
            </p>
          )}
        </form>
      </div>
    </section>
  );
}

function AccountsInbox({ account, canDelete }: { account: InboxAccount; canDelete: boolean }) {
  const channel = brandForAccount(account.platform);
  const [history, setHistory] = useState<string[]>([]);
  const [selected, setSelected] = useState<ZernioThread>();
  const [archived,setArchived]=useState(false);
  const [revision, refresh] = useState(0);
  const query = new URLSearchParams({ accountId: account.accountId });
  if (history.length) query.set("cursor", history[history.length - 1]!);
  const data = usePage<ZernioThread>(query.toString(), revision);
  return (
    <div className="grid min-h-72 divide-y overflow-hidden rounded-2xl border bg-card sm:grid-cols-[minmax(14rem,1fr)_2fr] sm:divide-x sm:divide-y-0">
      <section className="space-y-2 p-4">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-subtle p-2.5">
          <h2 className="mr-auto text-sm font-semibold">{archived?"Fechado":"Conversas"}</h2>
          {isEmailPlatform(account.platform) && <Button size="sm" variant="ghost" onClick={()=>{setArchived(!archived);setSelected(undefined);setHistory([]);}}>{archived?"Voltar":"Fechado"}</Button>}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refresh((n) => n + 1)}
          >
            Atualizar
          </Button>
        </div>
        {data?.error && <p role="alert">{data.error}</p>}
        {!data && <p>Carregando…</p>}
        {data?.page?.items.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhuma conversa disponível.
          </p>
        )}
        {data?.page?.items.filter(t=>Boolean(t.archived)===archived).map((t) => (
          <button
            key={t.id}
            type="button"
            className={
              "block w-full rounded-md p-2 text-left hover:bg-accent " +
              (selected?.id === t.id ? "bg-accent" : "")
            }
            onClick={() => setSelected(t)}
          >
            <strong className="flex items-center gap-3 text-sm">
              <AvatarChannel channel={isEmailPlatform(account.platform) ? "email" : channel}>
                <ContactAvatar name={t.name} seed={t.id} src={t.picture} size="sm" />
              </AvatarChannel>
              <span className="truncate">{t.name}</span>
            </strong>
            <span className="line-clamp-2 text-xs text-muted-foreground">
              {t.preview}
            </span>
          </button>
        ))}
        <Paging
          label="Mais conversas"
          next={data?.page?.next}
          history={history}
          setHistory={setHistory}
        />
      </section>
      {selected ? (
        <Thread
          key={selected.id}
          accountId={account.accountId}
          channel={channel}
          thread={selected}
          onArchived={()=>{setSelected(undefined);refresh(n=>n+1);}}
          onDeleted={canDelete ? () => { setSelected(undefined); refresh(n => n + 1); } : undefined}
          refreshList={() => refresh((n) => n + 1)}
        />
      ) : (
        <p className="p-4 text-sm text-muted-foreground">
          Selecione uma conversa.
        </p>
      )}
    </div>
  );
}

export function ZernioInbox({
  accounts,
  canConfigure,
}: {
  accounts: InboxAccount[];
  canConfigure: boolean;
}) {
  const [accountId, setAccountId] = useState(accounts[0]?.accountId);
  const selected = accounts.find((a) => a.accountId === accountId);
  return (
    <div className="h-full min-w-0 space-y-3 overflow-y-auto bg-subtle p-3 sm:p-5">
      <PageHeader
        title="Conversas do Zernio"
        icon={MessagesSquare}
        className="rounded-2xl border bg-background px-3 py-2.5 sm:px-4"
        actions={
          <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/inbox" aria-label="Voltar à caixa de entrada">
            <ArrowLeft size={15} aria-hidden /> Caixa de entrada
          </Link>
        }
      />
      {accounts.length ? (
        <label className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm">
          <span className="font-medium">Conta</span>
          <select
            className="max-w-full rounded-lg border border-input bg-background px-3 py-1.5"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
          >
            {accounts.map((a) => (
              <option key={a.accountId} value={a.accountId}>
                {a.name} · {a.platform}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
          <p className="text-sm text-text-2">Nenhuma conta adicional conectada.</p>
          {canConfigure && (
            <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/settings/zernio">
              <Settings2 size={15} aria-hidden /> Configurar Zernio
            </Link>
          )}
        </div>
      )}
      {selected && (
        <AccountsInbox key={selected.accountId} account={selected} canDelete={canConfigure} />
      )}
    </div>
  );
}
