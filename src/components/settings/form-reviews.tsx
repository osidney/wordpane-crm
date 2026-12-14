"use client";

import { useEffect, useCallback, useState } from "react";
import { Button } from "@/components/ui/button";

type Review = {
  hookId: string;
  fingerprint: string;
  hook: string;
  name: string;
  email: string;
  phone: string;
};
type Match = { id: string; name: string; phone: string | null; byPhone: boolean; byEmail: boolean };

const endpoint = "/api/settings/forms/reviews";
async function request(query = "", body?: object) {
  const response = await fetch(endpoint + query, body ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  } : { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível carregar os envios.");
  return data;
}

function ReviewRow({ review, onSaved, auto = false }: { review: Review; onSaved: () => void; auto?: boolean }) {
  const [matches, setMatches] = useState<Match[]>();
  const [selection, setSelection] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { hookId, fingerprint } = review;
  const load = useCallback(async () => {
    setError("");
    setBusy(true);
    try {
      const { matches } = await request("?" + new URLSearchParams({ hookId, fingerprint }));
      setMatches(matches);
      setSelection("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível localizar os contatos.");
    } finally { setBusy(false); }
  }, [hookId, fingerprint]);
  useEffect(() => { if (auto) void load(); }, [auto, load]);

  const save = async () => {
    setError("");
    setBusy(true);
    try {
      await request("", { hookId, fingerprint, contactId: selection === "new" ? null : selection });
      window.dispatchEvent(new Event("action-reminders-changed"));
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível vincular o envio.");
      setMatches(undefined);
    } finally { setBusy(false); }
  };

  return <article className="space-y-2 rounded-xl border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 break-words">
        <h3 className="text-sm font-semibold">{review.name}</h3>
        <p className="text-xs text-text-2">{[review.hook, review.phone, review.email].filter(Boolean).join(" · ")}</p>
      </div>
      {!matches && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void load()}>
        {busy ? "Buscando…" : "Escolher contato"}
      </Button>}
    </div>
    {matches && <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-sm">
        Vincular envio a
        <select
          className="mt-1 block w-full rounded-lg border bg-background p-2"
          value={selection}
          onChange={event => setSelection(event.target.value)}
          disabled={busy}
        >
          <option value="">Selecione uma opção</option>
          {matches.map(match => <option key={match.id} value={match.id}>
            {[match.name, match.phone, match.byPhone && "Telefone coincide", match.byEmail && "E-mail coincide"].filter(Boolean).join(" · ")}
          </option>)}
          <option value="new">Criar outro contato</option>
        </select>
      </label>
      <Button type="button" size="sm" disabled={!selection || busy} onClick={() => void save()}>
        {selection === "new" ? "Criar e registrar envio" : "Vincular envio"}
      </Button>
    </div>}
    {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
  </article>;
}

export function FocusedReview({review}: {review:Review}) {
  const [saved, setSaved] = useState(false);
  return saved ? <p role="status">Vínculo confirmado. O envio foi registrado no CRM.</p> : <>
    <p className="text-sm text-text-2">Confira o telefone e o e-mail antes de escolher o contato que receberá este envio.</p>
    <ReviewRow auto review={review} onSaved={() => setSaved(true)} />
  </>;
}

export function FormReviews() {
  const [items, setItems] = useState<Review[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function refresh() {
    setBusy(true);
    setError("");
    try { setItems((await request()).items); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível carregar os envios."); }
    finally { setBusy(false); }
  }

  return <details className="rounded-xl border p-4" onToggle={event => {
    if (event.currentTarget.open && !items && !busy) void refresh();
  }}>
    <summary className="cursor-pointer font-semibold">Vínculos para revisar{items?.length ? " · " + items.length : ""}</summary>
    <div className="mt-3 space-y-2">
      <p className="text-xs text-text-2">Escolha o contato quando o telefone e o e-mail apontarem para cadastros diferentes ou houver mais de uma correspondência.</p>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void refresh()}>
        {busy ? "Carregando…" : "Atualizar"}
      </Button>
      {notice && <p role="status" className="text-xs text-text-2">{notice}</p>}
      {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
      {items?.length === 0 && <p className="text-sm text-text-2">Nenhum envio aguardando revisão.</p>}
      {items?.map(review => <ReviewRow key={review.hookId + review.fingerprint} review={review} onSaved={() => {
        setNotice("Envio registrado.");
        void refresh();
      }} />)}
    </div>
  </details>;
}
