"use client";

import { Pencil } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";

type Funnel = { id: string; name: string };

export function RenameFunnel({ funnel, onSaved, compact = false }: {
  funnel: Funnel;
  onSaved: (updated: Funnel) => void;
  compact?: boolean;
}) {
  const formId = useId();
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = !!name?.trim() && name.trim() !== funnel.name;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || busy || !name) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/settings/funnels", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: funnel.id, name: name.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || "Não foi possível renomear o funil de vendas.");
      onSaved({ id: funnel.id, name: data.name });
      setName(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao renomear o funil de vendas.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button type="button" variant="outline" size="sm" title="Renomear funil de vendas" aria-label="Renomear funil de vendas"
      className={compact ? "h-9 w-9 shrink-0 p-0" : undefined}
      onClick={() => { setError(""); setName(funnel.name); }}>
      <Pencil size={15} aria-hidden />{!compact && "Renomear funil de vendas"}
    </Button>
    {name !== null && <CrmDialog compact title="Renomear funil de vendas" icon={Pencil}
      description="As etapas, negociações e automações serão mantidas."
      busy={busy} onClose={() => setName(null)}
      footer={<>
        <Button variant="outline" disabled={busy} onClick={() => setName(null)}>Cancelar</Button>
        <Button type="submit" form={formId} disabled={!valid || busy}>{busy ? "Salvando…" : "Salvar nome"}</Button>
      </>}>
      <form id={formId} onSubmit={save}>
        <label className="grid gap-2 text-sm font-medium">Nome do funil de vendas
          <Input required maxLength={60} value={name} data-dialog-autofocus disabled={busy}
            onChange={e => { setName(e.target.value); setError(""); }} />
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-danger-text">{error}</p>}
      </form>
    </CrmDialog>}
  </>;
}
