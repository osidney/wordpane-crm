"use client";
import { AgentBrief } from "./brief";
import { useState } from "react";
import { BookOpenCheck, ChevronRight, Check, Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";

const path = "/api/inbox/agent-memory";
type Memory = {
  contact: string;
  version: string | null;
  text: string;
  suggestion: string;
  updated: string | null;
};

export function ContactMemory({
  thread,
  contact,
  onSaved,
  evidence,
}: {
  onSaved?: (text: string) => void;
  evidence?: string;
  thread: string;
  contact: string;
}) {
  const [open, show] = useState(false);
  const [data, load] = useState<Memory>();
  const [draft, write] = useState("");
  const [erasing, erase] = useState(false);
  const [busy, wait] = useState(false);
  const [error, report] = useState("");
  const [status, announce] = useState("");
  function close() {
    show(false);
    load(undefined);
    write("");
    erase(false);
    report("");
  }
  async function read() {
    announce("");
    show(true);
    wait(true);
    try {
      const res = await fetch(path + "?thread=" + encodeURIComponent(thread), {
        cache: "no-store",
      });
      const info = await res.json();
      if (!res.ok || info.contact !== contact) {
        report(
          info.error?.message || "Reabra a conversa para conferir o contato.",
        );
        return;
      }
      load(info);
      write(info.text);
    } catch {
      report("Não foi possível consultar a memória.");
    } finally {
      wait(false);
    }
  }
  async function save() {
    if (!data) return;
    wait(true);
    report("");
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          thread,
          contact,
          version: data.version,
          op: erasing ? "erase" : "approve",
          text: erasing ? undefined : draft.trim(),
        }),
      });
      if (!res.ok) {
        report(
          (await res.json()).error?.message ||
            "Confira o conteúdo antes de salvar.",
        );
        return;
      }
      announce(erasing ? "Memória apagada." : "Memória aprovada.");
      onSaved?.(erasing ? "" : draft.trim());
      close();
    } catch {
      report("Reabra a memória para confirmar se a alteração foi salva.");
    } finally {
      wait(false);
    }
  }
  const combined = [draft.trim(), data?.suggestion].filter(Boolean).join("\n");
  return (
    <>
      <button
        type="button"
        className="mt-3 flex w-full items-center gap-2 rounded-xl border bg-card px-3 py-2 text-left text-xs font-semibold hover:bg-brand-tint"
        onClick={read}
      >
        <BookOpenCheck
          size={16}
          className="shrink-0 text-brand-text"
          aria-hidden
        />
        {onSaved ? "Revisar e corrigir memória" : "Memória do contato"}
        <ChevronRight className="ml-auto shrink-0" size={14} aria-hidden />
      </button>
      {status && (
        <p role="status" className="mt-1 text-xs text-brand-text">
          {status}
        </p>
      )}
      {open && (
        <CrmDialog
          title={erasing ? "Apagar memória?" : "Memória do contato"}
          description={
            erasing
              ? "A anotação deixará de ser usada pelos agentes. O histórico da conversa permanece."
              : "Apenas agentes com acesso ao histórico e à memória usam esta anotação nas próximas respostas."
          }
          icon={BookOpenCheck}
          onClose={close}
          busy={busy}
          footer={
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
              {!!data?.text && !erasing && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="mr-auto text-destructive"
                  disabled={busy}
                  onClick={() => {
                    erase(true);
                    report("");
                  }}
                >
                  <Trash2 size={14} />
                  Apagar
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => (erasing ? erase(false) : close())}
              >
                {erasing ? "Voltar" : "Fechar"}
              </Button>
              {data && (
                <Button
                  type="button"
                  size="sm"
                  variant={erasing ? "destructive" : "default"}
                  onClick={save}
                  disabled={
                    busy ||
                    (!erasing && (!draft.trim() || draft.trim() === data.text))
                  }
                >
                  {erasing ? <Trash2 size={14} /> : <Check size={14} />}
                  {erasing ? "Confirmar exclusão" : "Aprovar e salvar"}
                </Button>
              )}
            </div>
          }
        >
          <div className="grid min-w-0 gap-3 text-sm">
            {busy && !data && <p role="status">Carregando…</p>}
            {data && !erasing && (
              <>
                <label className="grid gap-1.5 font-semibold">
                  Preferências e contexto
                  <textarea
                    maxLength={2000}
                    value={draft}
                    onChange={(e) => write(e.target.value)}
                    disabled={busy}
                    className="min-w-0 w-full rounded-xl border bg-background p-3 text-sm font-normal"
                    rows={6}
                    placeholder="Ex. Prefere reuniões pela manhã e propostas por e-mail."
                  />
                </label>
                <div className="flex flex-wrap justify-between gap-1 text-xs text-text-2">
                  <span>
                    {data.text && data.updated
                      ? "Aprovada em " +
                        new Date(data.updated).toLocaleString("pt-BR")
                      : "Sem anotação aprovada"}
                  </span>
                  <span>{draft.length}/2.000</span>
                </div>
                {evidence && (
                  <div className="rounded-xl border bg-subtle p-3 text-xs">
                    <strong>Sinais para conferir</strong>
                    <p className="mt-2 whitespace-pre-line [overflow-wrap:anywhere]">
                      {evidence}
                    </p>
                  </div>
                )}
                {data.suggestion && (
                  <div className="grid min-w-0 gap-2 rounded-xl border bg-subtle p-3">
                    <strong className="text-xs">Resumo sugerido pela IA</strong>
                    <AgentBrief summary={data.suggestion} />
                    <div className="flex flex-wrap justify-end gap-2">
                      {combined.length > 2000 && (
                        <span className="text-xs">
                          Reduza a anotação para incluir o resumo.
                        </span>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          busy ||
                          combined.length > 2000 ||
                          draft.includes(data.suggestion)
                        }
                        onClick={() => write(combined)}
                      >
                        <Plus size={14} />
                        Incluir no texto
                      </Button>
                    </div>
                  </div>
                )}
                <p className="text-xs leading-5 text-text-2">
                  Confira a precisão antes de aprovar. Evite senhas, dados
                  bancários e informações sensíveis.
                </p>
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </CrmDialog>
      )}
    </>
  );
}
