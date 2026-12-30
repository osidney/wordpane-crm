"use client";

import { useState } from "react";
import { ArrowRightLeft, ClipboardList, UserRound } from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import type { TeamDirectory } from "@/lib/work-queue";

export function Assignment({
  id,
  owner,
  team,
  email,
  refresh,
  fullWidth = false,
}: {
  id: string;
  owner?: string | null;
  team: TeamDirectory;
  email?: { accountId: string; proof: string };
  refresh: () => void;
  fullWidth?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [transfer, setTransfer] = useState<{ target: string; readOnly: boolean } | null>(null);
  const [summary, setSummary] = useState("");
  const available = email ? team.inboxEmailOperators ?? team.inboxOperators : team.inboxOperators;
  const operators = available && new Set(available);
  const assignee = fullWidth && team.members.find((member) => member.id === owner);
  const recipient = team.members.find((member) => member.id === transfer?.target);

  function closeTransfer() {
    setTransfer(null);
    setError("");
  }

  async function prepare(value: string, readOnly = false) {
    setError("");
    setTransfer({ target: value, readOnly });
    setSummary("");
    setBusy(true);
    try {
      const params = new URLSearchParams({
        summary: id,
        ...(email ? { account: email.accountId, proof: email.proof } : {}),
        ...(readOnly ? { saved: "1" } : {}),
      });
      const res = await fetch("/api/sales-tools?" + params, {
        cache: "no-store",
      });
      if (!res.ok) throw Error();
      setSummary((await res.json()).summary);
    } catch {
      setError("Não foi possível carregar o resumo.");
    } finally {
      setBusy(false);
    }
  }

  async function change(value: string, note?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/inbox/assignment", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          email,
          previous: owner ?? null,
          assignee: value || null,
          summary: note,
        }),
      });
      if (!res.ok) setError((await res.json()).error.message);
      if (res.ok) closeTransfer();
      refresh();
    } catch {
      setError("Falha ao salvar o responsável.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={fullWidth ? "relative min-w-0 w-full text-sm" : "max-w-[9rem] text-xs"}>
      {assignee && (
        <div className="pointer-events-none absolute left-2 top-1.5">
          <ContactAvatar name={assignee.name} seed={assignee.id} src={assignee.photo} size="sm" />
        </div>
      )}
      <select
        className={fullWidth ? "h-10 w-full truncate rounded-lg border bg-card pr-6 " + (assignee ? "pl-11" : "pl-3") : "w-full truncate rounded-lg border bg-background px-1 py-1.5"}
        aria-label="Responsável pelo atendimento"
        disabled={!!transfer || busy || (operators && !operators.has(team.current))}
        value={owner ?? ""}
        onChange={(e) => {
          const value = e.target.value;
          if (value && (owner || value !== team.current)) void prepare(value);
          else void change(value);
        }}
      >
        <option value="">Sem responsável</option>
        {team.members.filter(member => !operators || operators.has(member.id) || member.id === owner).map((member) => (
          <option key={member.id} value={member.id} disabled={operators && !operators.has(member.id)}>
            {member.id === team.current && !owner ? "Assumir atendimento" : member.name}
          </option>
        ))}
      </select>
      {email && owner && (
        <Button type="button" variant="ghost" size="sm" className="mt-1 h-auto whitespace-normal px-1 py-1 text-left text-brand-text" disabled={busy && !transfer} onClick={() => void prepare(owner, true)}>
          Resumo da transferência
        </Button>
      )}
      {transfer && (
        <CrmDialog
          title="Resumo da transferência"
          icon={ArrowRightLeft}
          onClose={closeTransfer}
          busy={busy}
          footer={
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={closeTransfer}>
                {transfer.readOnly ? "Fechar" : "Cancelar"}
              </Button>
              {!transfer.readOnly && (
                <Button type="button" disabled={busy || !summary.trim()} onClick={() => void change(transfer.target, summary)}>
                  Transferir com resumo
                </Button>
              )}
            </>
          }
        >
          <div className="flex items-center gap-3 rounded-xl border border-brand-soft bg-brand-tint p-3.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-card text-brand-text">
              <UserRound size={18} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-text-2">{transfer.readOnly ? "Responsável" : "Novo responsável"}</p>
              <strong className="break-words text-sm">{recipient?.name ?? "Pessoa da equipe"}</strong>
            </div>
          </div>
          {transfer.readOnly ? (
            <div className="mt-4 rounded-xl border bg-subtle p-3.5 text-sm">
              <p className="mb-2 flex items-center gap-2 font-semibold">
                <ClipboardList size={16} aria-hidden /> Resumo registrado
              </p>
              <p className="whitespace-pre-line break-words text-text-2">
                {summary || (busy ? "Carregando resumo…" : "Sem resumo registrado.")}
              </p>
            </div>
          ) : (
            <label className="mt-4 grid gap-2 text-sm font-semibold">
              Resumo para a equipe
              <textarea
                className="min-h-36 w-full rounded-xl border bg-subtle p-3 text-sm font-normal leading-relaxed focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                rows={7}
                value={summary}
                placeholder={busy && !summary ? "Carregando resumo…" : "Anote o contexto e o próximo passo do atendimento."}
                maxLength={2500}
                disabled={busy}
                onChange={(event) => setSummary(event.target.value)}
              />
            </label>
          )}
          {error && <p role="alert" className="mt-3 rounded-lg border border-danger-soft bg-danger-tint p-2.5 text-sm text-danger-text">{error}</p>}
        </CrmDialog>
      )}
      {!transfer && error && (
        <span role="alert" className="text-danger-text">
          {error}
        </span>
      )}
    </div>
  );
}
