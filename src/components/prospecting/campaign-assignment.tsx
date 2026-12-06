"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Notice, useData } from "./common";
import s from "./prospecting.module.css";

export type SelectedCompany = { id: string; name: string };
type Options = {
  drafts: { id: string; name: string; sender: string; revision: string }[];
  senders: { id: string; name: string; provider: string }[];
};
type Skipped = { companyId: string; reason: string };
type Result = {
  id: string;
  name: string;
  added: number;
  total: number;
  skipped: Skipped[];
};

export function CampaignAssignment({
  companies,
  onSaved,
  onClose,
}: {
  companies: SelectedCompany[];
  onSaved: () => void;
  onClose?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<{ signature: string; id: string } | null>(null);
  const [version, setVersion] = useState(0);
  const { data, error: loadError } = useData<Options>(
    "/api/prospecting/campaigns",
    version,
  );
  const [target, setTarget] = useState("new");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [skipped, setSkipped] = useState<Skipped[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  useEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !data || result) return;
    const f = new FormData(e.currentTarget);
    const draft = data.drafts.find((x) => x.id === f.get("draft"));
    if (target === "draft" && !draft) return;
    const payload = {
      companyIds: companies.map((c) => c.id),
      target:
        target === "new"
          ? {
              kind: "new",
              name: String(f.get("name")).trim(),
              sender: f.get("sender"),
            }
          : { kind: "draft", id: draft!.id, revision: draft!.revision },
    };
    const signature = JSON.stringify(payload);
    if (request.current?.signature !== signature)
      request.current = { signature, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setSkipped([]);
    try {
      const res = await fetch("/api/prospecting/campaigns", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: request.current.id }),
      });
      const value = await res.json();
      if (!res.ok) {
        if (res.status === 409) setVersion((n) => n + 1);
        setSkipped(value.skipped || value.error?.skipped || []);
        throw new Error(
          value.error?.message ||
            "Não foi possível salvar o público no rascunho.",
        );
      }
      setResult(value);
      onSaved();
      setSkipped(value.skipped || []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <>
      {companies.length > 1 && (
        <details>
          <summary className="cursor-pointer text-sm text-brand-ink">
            Ver empresas selecionadas
          </summary>
          <ul className="mt-2 max-h-32 list-inside list-disc overflow-auto text-sm">
            {companies.map((c) => (
              <li key={c.id}>{c.name}</li>
            ))}
          </ul>
        </details>
      )}
      <Notice message={error || loadError} error />
      {loadError && (
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setVersion((n) => n + 1)}
          >
            Tentar novamente
          </Button>
        </div>
      )}
      {result ? (
        <>
          <Notice
            message={
              result.name +
              " · " +
              result.added +
              " adicionadas · " +
              result.total +
              " no público"
            }
          />
          <div className={s.actions}>
            <Link
              className={buttonVariants()}
              href={"/campanhas?rascunho=" + encodeURIComponent(result.id)}
            >
              Abrir rascunho
            </Link>
            {!onClose && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  request.current = null;
                  setResult(null);
                  setSkipped([]);
                  setTarget("new");
                  setVersion(value => value + 1);
                }}
              >
                Adicionar a outra campanha
              </Button>
            )}
          </div>
        </>
      ) : data ? (
        <form onSubmit={save} className={s.stack}>
          <div className={onClose ? s.stack : s.grid}>
            <Field label="Destino">
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="new">Novo rascunho</option>
                <option value="draft" disabled={!data.drafts.length}>
                  Rascunho existente
                </option>
              </select>
            </Field>
            {target === "new" ? (
              <>
                <Field label="Nome da campanha">
                  <input
                    name="name"
                    required
                    maxLength={100}
                    placeholder="Ex.: propostas de hospedagem"
                  />
                </Field>
                <Field label="Conexão de WhatsApp">
                  <select name="sender" required defaultValue="">
                    <option value="">Selecione a conexão</option>
                    {data.senders.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} · {x.provider}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            ) : (
              <Field label="Escolher rascunho">
                <select name="draft" defaultValue="" required>
                  <option value="">Selecione a campanha</option>
                  {data.drafts.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          {target === "new" && !data.senders.length && (
            <p className={s.meta}>
              Conecte um número de WhatsApp para preparar a campanha.
            </p>
          )}
          <p className={s.meta}>
            Você pode revisar o público e a mensagem antes de iniciar a
            campanha.
          </p>
          <div>
            <Button
              disabled={busy || (target === "new" && !data.senders.length)}
            >
              {busy ? "Salvando…" : "Salvar no rascunho"}
            </Button>
          </div>
        </form>
      ) : (
        !loadError && <p className={s.meta}>Carregando rascunhos…</p>
      )}
      {skipped.length > 0 && (
        <section>
          <h3 className="font-semibold">Empresas não adicionadas</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {skipped.map((x) => (
              <li key={x.companyId}>
                <strong>
                  {companies.find((c) => c.id === x.companyId)?.name ||
                    "Empresa"}
                </strong>{" "}
                · {x.reason}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
  if (!onClose) {
    return (
      <section className={s.actionPanel} aria-label="Adicionar à campanha">
        <h3>Adicionar à campanha</h3>
        {content}
      </section>
    );
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="campaign-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border bg-popover p-5 text-foreground shadow-xl backdrop:bg-overlay"
    >
      <div className={s.stack}>
        <header className={s.toolbar}>
          <h2 id="campaign-dialog-title" className="text-xl font-semibold">
            Adicionar à campanha
          </h2>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={onClose}
            disabled={busy}
            aria-label="Fechar"
          >
            <X size={17} />
          </Button>
        </header>
        <p className={s.meta}>
          {companies.length === 1
            ? companies[0]?.name
            : companies.length + " empresas selecionadas"}
        </p>
        {content}
      </div>
    </dialog>
  );
}
