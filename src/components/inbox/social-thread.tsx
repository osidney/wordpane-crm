"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { commentTracker, syncNotice } from "./social-notice";
import { suggestComment } from "@/server/marketing/comment-suggestion";
import { Copy, Sparkles } from "lucide-react";
import { chatSurface } from "./chat-layout";
import { useState, useCallback, useEffect, useRef } from "react";
import {
  ArrowLeft,
  CircleCheck,
  Send,
  Globe,
  Lock,
  Bookmark,
  UserRound,
  X,
  Clock3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContactAvatar } from "@/components/avatar";
import { brandForAccount } from "@/components/channel-badge";
import { AvatarChannel } from "./avatar-channel";
import {
  channelNames,
  labels,
  socialMode,
  waiting,
  type Mode,
} from "@/lib/inbox-social";
import type { InboxEmail } from "@/lib/zernio-inbox";
import {
  actSocialInbox,
  readSocialInbox,
} from "@/server/marketing/inbox-social";
import { signal } from "@/lib/marketing-community";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { cn } from "@/lib/utils";
export function useSocialInbox(enabled: boolean) {
  const [rows, set] = useState<InboxEmail[]>([]),
    [notice, say] = useState(""),
    [alert, announce] = useState(""),
    tracker = useRef(commentTracker()),
    pending = useRef(false),
    seq = useRef(0);
  const drafts = useRef(new Map<string, string>());
  const refresh = useCallback(async () => {
    if (!enabled) return;
    pending.current = true;
    const n = ++seq.current;
    try {
      const data = await readSocialInbox();
      if (n !== seq.current) return;
      set(data.rows);
      const added = tracker.current(data.rows);
      if (added)
        announce(
          added === 1
            ? "Novo comentário recebido"
            : added + " novos comentários recebidos",
        );
      say(syncNotice(data.pendingComments, data.incomplete));
    } catch {
      if (n === seq.current) {
        set([]);
        say("Não foi possível consultar as interações sociais.");
      }
    } finally {
      if (n === seq.current) pending.current = false;
    }
  }, [enabled]);
  useEffect(() => {
    if (!alert) return;
    const timeout = setTimeout(() => announce(""), 7500);
    return () => clearTimeout(timeout);
  }, [alert]);
  useEffect(() => {
    if (!enabled) return;
    const generation = seq;
    void refresh();
    const update = () => {
      if (document.visibilityState === "visible" && !pending.current)
        void refresh();
    };
    const timer = setInterval(update, 30000);
    document.addEventListener("visibilitychange", update);
    return () => {
      generation.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [enabled, refresh]);
  return {
    rows: enabled ? rows : [],
    notice: enabled ? [alert, notice].filter(Boolean).join(" · ") : "",
    refresh,
    drafts,
  };
}
const modes = {
  public: ["Público", "Visível para todos", Globe],
  private: ["Privado", "Somente o contato", Lock],
  note: ["Nota interna", "Somente a equipe", Bookmark],
} as const;
const fmt = (v?: string) =>
  v && Number.isFinite(Date.parse(v))
    ? new Date(v).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "";
export function SocialThread({
  row,
  back,
  box,
}: {
  row: InboxEmail;
  back: () => void;
  box: ReturnType<typeof useSocialInbox>;
}) {
  const s = row.social!,
    channel =
      row.account.platform === "facebook"
        ? "facebook"
        : brandForAccount(row.account.platform);
  const [active, change] = useState<Mode>("public"),
    [details, show] = useState(false),
    [confirm, ask] = useState(false),
    [busy, lock] = useState(false),
    [error, warn] = useState(""),
    [, paint] = useState(0);
  const [copied, setCopied] = useState(false);
  const copyOnly =
    !s.writable &&
    s.section === "comments" &&
    !row.archived &&
    !s.item.reply &&
    !s.item.blocked &&
    !s.history.some((h) => h.mode === "public");
  const allowed = (mode: Mode) =>
    (mode === "public" && copyOnly) ||
    (socialMode(s, row.account.platform, mode) &&
      (mode === "note" || !row.archived));
  const mode = allowed(active) ? active : "note",
    copy = copyOnly && mode === "public",
    key = row.key + ":" + (copy ? "copy" : mode),
    body = box.drafts.current.get(key) ?? "";
  const root = useRef<HTMLDivElement>(null);
  const refresh = box.refresh;
  useEffect(() => {
    if (row.unread)
      void actSocialInbox({ id: row.id, op: "read" })
        .then(refresh)
        .catch(() => warn("Falha ao marcar como lida."));
  }, [row.id, row.unread, refresh]);
  useEffect(() => {
    const el = root.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [s.history.length]);
  async function act(op: Mode | "close" | "open") {
    if (busy || (!s.writable && (op === "public" || op === "private"))) return;
    lock(true);
    warn("");
    ask(false);
    try {
      await actSocialInbox({
        id: row.id,
        op,
        confirmed: confirm,
        body: op === "close" || op === "open" ? undefined : body,
      });
      if (op === "close" || op === "open") back();
      else {
        box.drafts.current.delete(key);
        change(op);
      }
    } catch {
      warn(
        "Não foi possível confirmar a operação. Confira o histórico antes de repetir.",
      );
    } finally {
      await refresh();
      lock(false);
    }
  }
  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      warn("");
    } catch {
      warn("Selecione o rascunho e copie o texto manualmente.");
    }
  }
  async function suggest() {
    if (busy || body || mode === "note") return;
    if (
      !s.demo &&
      !(await askCrm({title:"Gerar sugestão com IA?", message:"Enviar o comentário e a legenda ao provedor de IA para sugerir uma resposta? Pode haver custo. A sugestão ficará como rascunho.", confirmLabel:"Gerar sugestão", tone:"success"}))
    )
      return;
    lock(true);
    warn("");
    try {
      const suggestion = await suggestComment(row.id, mode);
      if (!box.drafts.current.get(key)) box.drafts.current.set(key, suggestion);
      paint((v) => v + 1);
    } catch {
      warn(
        "Sugestão indisponível. Confira a conexão de IA ou tente novamente em um minuto.",
      );
    } finally {
      lock(false);
    }
  }
  const avatar = (
    <AvatarChannel channel={channel}>
      <ContactAvatar
        name={row.name}
        src={row.picture}
        seed={row.id}
        size="lg"
      />
    </AvatarChannel>
  );
  const origin = (
    <div className="min-w-0 flex-1">
      <h2 className="truncate text-base font-bold">{row.name}</h2>
      <p className="text-xs text-text-2">
        {channelNames[row.account.platform] ?? row.account.platform} ·{" "}
        {labels[s.section]}
      </p>
    </div>
  );
  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <section className="flex min-w-0 flex-1 flex-col gap-2">
        <header className="flex items-center gap-2 border-b bg-card p-2 lg:rounded-2xl lg:p-4">
          <button
            onClick={back}
            aria-label="Voltar à caixa de entrada"
            className="p-1 md:hidden"
          >
            <ArrowLeft size={19} />
          </button>
          {avatar}
          {origin}
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => act(row.archived ? "open" : "close")}
            aria-label={row.archived ? "Reabrir" : "Concluir"}
          >
            <CircleCheck size={16} />
            <span className="hidden sm:inline">
              {row.archived ? "Reabrir" : "Concluir"}
            </span>
          </Button>
          <button
            className="p-1 xl:hidden"
            aria-label="Detalhes da conversa"
            onClick={() => show(true)}
          >
            <UserRound size={18} />
          </button>
        </header>
        <div className={chatSurface}>
          <div
            ref={root}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-6"
          >
            {s.demo && (
              <p className="text-center text-xs text-text-2">
                Simulador local · Nenhuma mensagem será enviada
              </p>
            )}
            {s.caption && (
              <div className="mx-auto max-w-lg rounded-xl border bg-card p-3 text-sm">
                <p className="mb-1 text-xs text-text-2">
                  Publicação original · {row.account.name}
                </p>
                <b className="break-words">{s.caption}</b>
              </div>
            )}
            <div className="w-fit max-w-[92%] rounded-2xl rounded-tl-sm border bg-card p-3 text-sm shadow-sm">
              <div className="text-xs font-semibold text-brand-text">
                {labels[s.section]} · Público{" "}
                {s.item.rating
                  ? " · " + "★".repeat(Math.min(s.item.rating, 5))
                  : ""}
              </div>
              <p className="my-1 whitespace-pre-wrap break-words">
                {s.item.text}
              </p>
              <small>{fmt(row.time)}</small>
              {s.item.url && (
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-3 text-xs text-brand-text underline"
                  href={s.item.url}
                >
                  Ver na rede ↗
                </a>
              )}
            </div>
            {s.item.reply &&
              !s.history.some(
                (h) => h.mode === "public" && h.body === s.item.reply,
              ) && (
                <p className="ml-auto w-fit max-w-[92%] break-words rounded-xl bg-brand-tint p-3">
                  Resposta pública · {s.item.reply}
                </p>
              )}
            {s.history.map((h) => (
              <div
                key={h.id}
                className={cn(
                  "ml-auto w-fit max-w-[92%] rounded-xl border p-3 text-sm",
                  h.mode === "note" ? "bg-subtle" : "bg-brand-tint",
                )}
              >
                <small>
                  {h.origin === "automation" && (
                    <strong>Resposta automática · </strong>
                  )}
                  {modes[h.mode][0]}
                  {h.at && " · " + fmt(h.at)}
                </small>
                <p className="whitespace-pre-wrap break-words">{h.body}</p>
                {!h.origin && h.mode !== "note" && (
                  <small>
                    {s.demo
                      ? "Simulação"
                      : h.state === "accepted"
                        ? "Aceita pela integração"
                        : "Sem confirmação. Confira na rede."}
                  </small>
                )}
              </div>
            ))}
          </div>
          <div className="m-2 mt-0 shrink-0 rounded-xl border bg-card p-2 sm:p-3">
            {(copyOnly || !allowed("public")) && (
              <p className="text-xs text-text-2">
                {!s.writable
                  ? "Respostas nas redes desabilitadas nesta instalação."
                  : "Resposta pública indisponível ou já registrada."}
              </p>
            )}
            <div className="flex flex-wrap gap-1 border-b">
              {(Object.keys(modes) as Mode[]).filter(allowed).map((k) => {
                const Icon = modes[k][2];
                return (
                  <button
                    key={k}
                    disabled={busy}
                    aria-pressed={mode === k}
                    onClick={() => change(k)}
                    className="flex items-center gap-1 border-b-2 border-transparent px-1 py-2 text-xs font-semibold aria-pressed:border-primary aria-pressed:text-brand-text sm:px-3"
                  >
                    <Icon size={14} />
                    {k === "public" && copyOnly ? "Rascunho" : modes[k][0]}
                  </button>
                );
              })}
              {mode !== "note" && s.section === "comments" && s.item.text && (
                <button
                  type="button"
                  aria-label="Sugerir resposta com IA"
                  title={
                    body
                      ? "Limpe o rascunho para pedir uma sugestão"
                      : "Sugerir resposta com IA"
                  }
                  disabled={busy || !!body}
                  onClick={suggest}
                  className="ml-auto flex items-center gap-1 px-1 py-2 text-xs font-semibold text-brand-text disabled:opacity-50"
                >
                  <Sparkles size={14} />
                  <span className="hidden sm:inline">Sugerir com IA</span>
                </button>
              )}
            </div>
            <textarea
              maxLength={1000}
              aria-label={copy ? "Rascunho" : modes[mode][0]}
              disabled={busy}
              className="mt-1 block h-20 w-full resize-none bg-transparent p-2 text-base sm:text-sm"
              value={body}
              onChange={(e) => {
                setCopied(false);
                box.drafts.current.set(key, e.target.value);
                paint((x) => x + 1);
              }}
              placeholder={
                mode === "public"
                  ? "Escreva uma resposta pública…"
                  : mode === "private"
                    ? "Escreva uma mensagem privada…"
                    : "Escreva uma nota interna…"
              }
            />
            <div className="flex items-center justify-between gap-1 text-xs">
              <span>{copy ? "Sem envio pelo CRM" : modes[mode][1]}</span>
              <Button
                size="sm"
                disabled={busy || !body.trim()}
                onClick={() =>
                  copy ? copyDraft() : mode === "note" ? act(mode) : ask(true)
                }
              >
                {copy ? <Copy size={14} /> : <Send size={14} />}
                {copy
                  ? copied
                    ? "Copiado"
                    : "Copiar"
                  : mode === "note"
                    ? "Salvar nota"
                    : s.demo
                      ? "Simular"
                      : "Revisar envio"}
              </Button>
            </div>
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
      </section>
      <aside
        className={cn(
          "w-[min(94vw,302px)] overflow-auto rounded-2xl border bg-card text-sm xl:static xl:block",
          details ? "fixed inset-y-2 right-2 z-40 shadow-2xl" : "hidden",
        )}
      >
        <div className="flex items-center gap-2 border-b p-4 font-bold">
          <UserRound size={18} />
          Detalhes da conversa
          <button
            className="ml-auto xl:hidden"
            onClick={() => show(false)}
            aria-label="Fechar detalhes"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex items-center gap-3 p-4">
          {avatar}
          {origin}
        </div>
        <div className="space-y-2 border-y p-4">
          <b>Atendimento</b>
          <p className="break-words">{row.account.name}</p>
          <p className="flex items-center gap-1 rounded-lg bg-brand-tint p-2">
            <Clock3 size={15} />
            {row.archived
              ? "Fechada"
              : waiting(row)
                ? "Aguardando resposta"
                : "Respondida"}
          </p>
        </div>
        {row.time && (
          <div className="border-b p-4">
            <b>Recebida em</b>
            <p className="mt-1 text-text-2">{fmt(row.time)}</p>
          </div>
        )}
        <div className="space-y-2 p-4">
          <b>Sinal da interação</b>
          <p>{signal(s.item)}</p>
          <p className="text-xs text-text-2">
            Estimativa pelo texto e pela avaliação.
          </p>
        </div>
      </aside>
      {confirm && s.writable && allowed(active) && (
        <CrmDialog
          title={
            mode === "public"
              ? "Confirmar resposta pública"
              : "Confirmar mensagem privada"
          }
          icon={Send}
          onClose={() => ask(false)}
        >
          <div className="space-y-3 p-4 text-sm">
            <b>
              {row.name} · {row.account.name}
            </b>
            <p>{modes[mode][1]}</p>
            <p className="whitespace-pre-wrap break-words rounded-lg bg-subtle p-3">
              {body}
            </p>
            <Button onClick={() => act(mode)} disabled={busy}>
              {s.demo
                ? "Confirmar simulação"
                : mode === "public"
                  ? "Publicar resposta"
                  : "Enviar em privado"}
            </Button>
          </div>
        </CrmDialog>
      )}
    </div>
  );
}
