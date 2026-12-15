"use client";
import { Sequence } from "./sequence";
import { useEffect, useState } from "react";
import { ConversationBilling } from "@/components/asaas/conversation-billing";
import { Button } from "@/components/ui/button";
import { modes, tools, type Output } from "@/lib/agent-team";
type Turn = {
  id: string;
  state: string;
  label: string;
  reason: string;
  result?: Output & {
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
  async function act(op: string) {
    wait(true);
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, id: turn?.id, reply }),
      });
      notice(
        res.ok
          ? op === "sendDocument"
            ? "PDF enviado com aprovação da equipe."
            : op === "send"
              ? "Resposta enviada."
              : op === "apply"
                ? "Ação revisada. A mensagem não foi enviada."
                : "Sugestão descartada."
          : (await res.json()).error.message,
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
      {msg ? (
        <p role="status">{msg}</p>
      ) : (
        out && (
          <>
            <p>{out.summary}</p>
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
