"use client";
import { useEffect, useState } from "react";
import { Link2, Plus, X } from "lucide-react";
import {
  linkKinds,
  request,
  sameLink,
  type LinkKind,
  type ResolvedLink,
  type TaskLink,
} from "./model";
import s from "./tasks.module.css";
export function LinkPicker({
  links,
  add,
  remove,
}: {
  links: ResolvedLink[];
  add: (l: ResolvedLink) => void;
  remove: (l: TaskLink) => void;
}) {
  const [enabled, setEnabled] = useState(false),
    [kind, setKind] = useState<LinkKind>("conversation"),
    [query, setQuery] = useState(""),
    [found, setFound] = useState<ResolvedLink[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    setBusy(true);
    setError("");
    setFound([]);
    const t = setTimeout(() => {
      request<{ items: ResolvedLink[] }>(
        "/api/tasks/links?" + new URLSearchParams({ kind, q: query.trim() }),
        "GET",
        undefined,
        c.signal,
      )
        .then((r) => {
          if (!c.signal.aborted) setFound(r.items);
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(e.message);
        })
        .finally(() => {
          if (!c.signal.aborted) setBusy(false);
        });
    }, 220);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [enabled, kind, query]);
  return (
    <div className={s.formLinks}>
      <div className={s.subhead}>
        <h3>
          <Link2 size={16} />
          Vínculos com o CRM
        </h3>
        <button
          type="button"
          onClick={() => setEnabled((v) => !v)}
          aria-expanded={enabled}
        >
          {enabled ? "Fechar busca" : "Vincular registro"}
        </button>
      </div>
      {links.length > 0 && (
        <ul className={s.linkList}>
          {links.map((l) => (
            <li key={l.kind + l.id}>
              <span>
                <small>{linkKinds[l.kind]}</small>
                {l.label}
              </span>
              <button
                type="button"
                aria-label={"Remover vínculo " + l.label}
                onClick={() => remove(l)}
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {enabled && (
        <div className={s.picker}>
          <div className={s.formGrid}>
            <label>
              Tipo de registro
              <select
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as LinkKind);
                  setQuery("");
                }}
              >
                {Object.entries(linkKinds)
                  .filter(([k]) => k !== "emailMessage" && k !== "emailThread" && k !== "nativeMail")
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Buscar registro
              <input
                autoComplete="off"
                type="search"
                value={query}
                maxLength={160}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
          {error ? (
            <p role="alert">{error}</p>
          ) : busy ? (
            <p role="status">Buscando registros…</p>
          ) : !found.length ? (
            <p>Nenhum registro encontrado.</p>
          ) : (
            <ul>
              {found.map((l) => {
                const chosen = links.some((x) => sameLink(x, l));
                return (
                  <li key={l.kind + l.id}>
                    <button
                      type="button"
                      disabled={chosen}
                      onClick={() => add(l)}
                    >
                      <span>{l.label}</span>
                      {chosen ? "Vinculado" : <Plus size={14} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
