"use client";

import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { api, sources, when, type Company, type SearchOrigin } from "./common";
import { Button } from "@/components/ui/button";
import s from "./origins.module.css";

const title = (origin: SearchOrigin) =>
  [origin.query || "Busca", origin.location].filter(Boolean).join(" · ");

export function CompanyOrigins({
  company,
  searchId,
  onChanged,
  onFilter,
}: {
  company: Company;
  searchId: string;
  onChanged: (message: string) => void;
  onFilter: (id: string, name: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const origins = company.origins || [];
  const primary = origins.find((o) => o.searchId === searchId) ?? origins[0];
  if (!primary)
    return (
      <p className={s.noOrigin}>
        <Search size={14} aria-hidden /> Sem busca de origem registrada
      </p>
    );
  const list = [primary, ...origins.filter((o) => o !== primary)];
  const change = async (origin: SearchOrigin) => {
    if (busy) return;
    const removed = !origin.removedAt;
    setBusy(true);
    setError("");
    try {
      await api(
        "/api/prospecting/companies/" +
          encodeURIComponent(company.id) +
          "/origin",
        { searchId: origin.searchId, removed },
        "PATCH",
      );
      onChanged(
        removed
          ? company.name +
              " foi retirada da busca " +
              title(origin) +
              ". Consulte a ficha em Retiradas de buscas. Abordagens e campanhas já programadas continuam ativas."
          : company.name + " foi restaurada na busca " + title(origin) + ".",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className={s.group}>
      <summary>
        <Search size={15} aria-hidden />
        <span>
          <small>
            {primary.removedAt ? "Retirada da busca" : "Busca de origem"}
          </small>
          <strong>{title(primary)}</strong>
          <small>
            {primary.sources?.length
              ? primary.sources.map((x) => sources[x] || x).join(", ") + " · "
              : ""}
            {primary.service} · {when(primary.foundAt)}
          </small>
        </span>
        {list.length > 1 && (
          <span className={s.counter}>+{list.length - 1}</span>
        )}
        <ChevronDown size={16} aria-hidden className={s.chevron} />
      </summary>
      <ul>
        {list.map((origin) => (
          <li key={origin.searchId}>
            {origin !== primary && (
              <div>
                <strong>{title(origin)}</strong>
                <p>
                  {origin.sources?.length
                    ? origin.sources.map((x) => sources[x] || x).join(", ") +
                      " · "
                    : ""}
                  {origin.service} · {when(origin.foundAt)}
                </p>
              </div>
            )}
            {origin.removedAt && <p>Retirada em {when(origin.removedAt)}</p>}
            <div className={s.actions}>
              {origin.searchId !== searchId && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    onFilter(
                      origin.searchId,
                      [origin.query, origin.location, origin.service]
                        .filter(Boolean)
                        .join(" · "),
                    )
                  }
                >
                  Ver empresas da busca
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void change(origin)}
              >
                {origin.removedAt
                  ? "Restaurar na busca"
                  : "Retirar desta busca"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
