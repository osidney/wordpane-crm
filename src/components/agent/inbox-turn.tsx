"use client";
import { BusinessShortcuts } from "./business-shortcuts";
import { AgentBrief } from "./brief";
import {SourceEvidence} from "@/components/agent/source-evidence";
import { Sequence } from "./sequence";
import { useEffect, useState } from "react";
import { ConversationBilling } from "@/components/asaas/conversation-billing";
import { Button } from "@/components/ui/button";
import { modes, tools, type Output } from "@/lib/agent-team";
type Turn = {
  id: string;
  state: string;
  label: string;
  canLearn?: boolean;
  evidence?: boolean;
  reason: string;
  result?: Output & {
    consultedModules?: string[];
    graphRun?: { document?: import("@/lib/agent-document").AgentDocument };
  };
};
type Info = { mode: keyof typeof modes; live: boolean; turn?: Turn };
const path = "/api/inbox/agent-turn";
export function useTeamTurn(thread: string) {
  const [data, set] = useState<{ thread: string; info: Info | null }>();
  useEffect(() => {
    let disposed = false;
    async function read() {
      try {
        const res = await fetch(
          path + "?thread=" + encodeURIComponent(thread),
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const info = await res.json();
        if (!disposed) set({ thread, info });
      } catch {}
    }
    void read();
    const timer = setInterval(() => {
      if (!document.hidden) void read();
    }, 15000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [thread]);
  return data?.thread === thread ? data.info : null;
}
export function TurnPanel({
  info,
  thread,
  contact,
  whatsapp,
}: {
  info: Info;
  thread: string;
  contact: string;
  whatsapp: boolean;
}) {
  const turn = info.turn,
    out = turn?.result,
    pdf = out?.graphRun?.document;
  const [reply, write] = useState(out?.reply ?? ""),
    [busy, wait] = useState(false),
    [msg, notice] = useState("");
  const [reason, setReason] = useState("Dúvida sem resposta");
  const [saved, report] = useState("");
  async function collect() {
    wait(true);
    try {
      const res = await fetch("/api/agent/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "collect", id: turn?.id, reason }),
      });
      report(
        res.ok
          ? "Dúvida enviada para revisão."
          : (await res.json()).error.message,
      );
    } catch {
      report("Não foi possível registrar a dúvida.");
    } finally {
      wait(false);
    }
  }
  async function act(op: string) {
    wait(true);
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, id: turn?.id, reply }),
      });
      const result = await res.json();
      if (res.ok && result.learning !== undefined) {
        notice(
          result.learning
            ? "Envio concluído. Correção registrada para revisão."
            : "Envio concluído. Não foi possível registrar a correção na fila.",
        );
        return;
      }
      notice(
        res.ok
          ? op === "sendDocument"
            ? "PDF enviado com aprovação da equipe."
            : op === "send"
              ? "Resposta enviada."
              : op === "apply"
                ? "Ação revisada. A mensagem não foi enviada."
                : "Sugestão descartada."
          : result.error.message,
      );
    } catch {
      notice("Confira o histórico da conversa antes de tentar novamente.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="mt-2 grid gap-2 text-xs">
      <b>{turn?.label || modes[info.mode]}</b>
      <p>{turn?.reason}</p>
      {turn?.evidence && <SourceEvidence turn={turn.id} />}
      {turn?.canLearn &&
        ["human", "failed", "observed", "rejected", "sent"].includes(
          turn.state,
        ) && (
          <details>
            <summary className="cursor-pointer font-semibold text-brand-text">
              Sinalizar dúvida para revisão
            </summary>
            <label className="my-2 block">
              Motivo sem dados pessoais
              <input
                className="mt-1 w-full rounded-xl border bg-background p-2"
                maxLength={360}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <Button
              variant="outline"
              size="sm"
              disabled={busy || reason.trim().length < 3}
              onClick={collect}
            >
              Enviar para revisão
            </Button>
            <p role="status">{saved}</p>
          </details>
        )}
      {msg ? (
        <p role="status">{msg}</p>
      ) : (
        out && (
          <>
            <AgentBrief summary={out.summary} />
            {turn?.state === "pending" && info.live && !!out.consultedModules?.length && (
              <BusinessShortcuts thread={thread} turn={turn.id} done={notice} consulted={out.consultedModules} />
            )}
            {out.action !== "none" && out.action !== "human" && (
              <div className="grid gap-1 rounded-xl border bg-card p-2">
                {out.plan?.length ? (
                  <>
                    <Sequence plan={out.plan} />
                    <p>
                      Aprovar executa as ações na ordem acima, sem enviar o
                      texto. Enviar só a resposta descarta o plano.
                    </p>
                  </>
                ) : (
                  <>
                    <b>{tools[out.action]}</b>
                    <p>{out.detail}</p>
                  </>
                )}
                {out.plan?.length ||
                ["followup", "task", "stage", "qualify"].includes(
                  out.action,
                ) ? (
                  <Button
                    disabled={busy}
                    size="sm"
                    variant="outline"
                    onClick={() => act("apply")}
                  >
                    {out.plan?.length
                      ? "Aprovar sequência"
                      : "Aprovar somente ação"}
                  </Button>
                ) : out.action === "billing" ? (
                  whatsapp ? (
                    <ConversationBilling
                      contactId={contact}
                      conversationId={thread}
                      details
                    />
                  ) : (
                    <p>Revise em Financeiro.</p>
                  )
                ) : (
                  <a
                    className="text-brand-text underline"
                    href={
                      out.action === "booking"
                        ? "/inbox?conversation=" +
                          encodeURIComponent(thread) +
                          "&acao=agendar"
                        : "/propostas?nova=1&contactId=" +
                          encodeURIComponent(contact)
                    }
                  >
                    Revisar manualmente
                  </a>
                )}
              </div>
            )}
            {pdf && (
              <div className="grid gap-2 rounded-xl border bg-card p-3">
                <b>Documento para revisão</b>
                {whatsapp ? (
                  <>
                    <a
                      className="break-all text-brand-text underline"
                      href={
                        path +
                        "?thread=" +
                        encodeURIComponent(thread) +
                        "&document=" +
                        encodeURIComponent(turn!.id)
                      }
                    >
                      Baixar {pdf.name}
                    </a>
                    <p>
                      O texto abaixo será a legenda do PDF. Enviar o documento
                      descarta outras ações e pausa a IA.
                    </p>
                    {reply.trim().length > 1024 && (
                      <p role="alert">
                        Reduza a legenda para até 1.024 caracteres.
                      </p>
                    )}
                  </>
                ) : (
                  <p>O PDF só pode ser enviado pelo WhatsApp.</p>
                )}
              </div>
            )}
            <textarea
              className="w-full rounded-xl border bg-background p-2"
              aria-label="Resposta sugerida"
              value={reply}
              rows={5}
              onChange={(e) => write(e.target.value)}
            />
            {reply.trim() !== out.reply?.trim() && (
              <p>
                Ao enviar, a correção vai para revisão no Laboratório. A
                publicação depende do proprietário.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-1">
              <Button
                variant="outline"
                disabled={busy}
                size="sm"
                onClick={() => act("reject")}
              >
                Descartar
              </Button>
              <Button
                size="sm"
                disabled={busy || !reply.trim()}
                onClick={() => act("send")}
              >
                Enviar só resposta
              </Button>
              {pdf && whatsapp && (
                <Button
                  size="sm"
                  disabled={busy || reply.trim().length > 1024}
                  onClick={() => act("sendDocument")}
                >
                  Aprovar e enviar PDF
                </Button>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
