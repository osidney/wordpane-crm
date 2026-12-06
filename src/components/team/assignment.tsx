"use client";
import { useRef, useState } from "react";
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
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState(""),
    [summary, setSummary] = useState(""),
    [readonly, setReadonly] = useState(false);
  async function prepare(value: string, read = false) {
    setError("");
    setTarget(value);
    setReadonly(read);
    setSummary("");
    setBusy(true);
    dialog.current?.showModal();
    try {
      const params = new URLSearchParams({
        summary: id,
        ...(email ? { account: email.accountId, proof: email.proof } : {}),
        ...(read ? { saved: "1" } : {}),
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
      if (res.ok) dialog.current?.close();
      refresh();
    } catch {
      setError("Falha ao salvar o responsável.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={fullWidth ? "w-full text-sm" : "max-w-[9rem] text-xs"}>
      <select
        className={fullWidth ? "w-full rounded-lg border bg-background px-3 py-2" : "w-full truncate rounded-lg border bg-background px-1 py-1.5"}
        aria-label="Responsável pelo atendimento"
        disabled={busy}
        value={owner ?? ""}
        onChange={(e) => {
          const v = e.target.value;
          if (v && (owner || v !== team.current)) void prepare(v);
          else void change(v);
        }}
      >
        <option value="">Sem responsável</option>
        {team.members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id === team.current && !owner ? "Assumir atendimento" : m.name}
          </option>
        ))}
      </select>
      {email && owner && (
        <button onClick={() => void prepare(owner, true)}>
          Resumo da transferência
        </button>
      )}
      <dialog
        ref={dialog}
        className="m-auto w-[min(94vw,26rem)] rounded-xl border bg-background p-4 text-foreground backdrop:bg-black/40"
      >
        <h2 className="mb-2 text-base font-semibold">
          Resumo da transferência
        </h2>
        {readonly ? (
          <p className="whitespace-pre-line">
            {summary || "Sem resumo registrado."}
          </p>
        ) : (
          <label>
            Para {team.members.find((m) => m.id === target)?.name}
            <textarea
              className="my-2 block w-full rounded border bg-background p-2 text-sm"
              rows={7}
              value={summary}
              maxLength={2500}
              disabled={busy}
              onChange={(e) => setSummary(e.target.value)}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex gap-4">
          <button
            type="button"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Fechar
          </button>
          {!readonly && (
            <button
              type="button"
              disabled={busy || !summary.trim()}
              onClick={() => void change(target, summary)}
            >
              Transferir com resumo
            </button>
          )}
        </div>
      </dialog>
      {error && (
        <span role="alert" className="text-danger-text">
          {error}
        </span>
      )}
    </div>
  );
}
