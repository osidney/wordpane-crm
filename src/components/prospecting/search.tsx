"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  api,
  cadences,
  Field,
  modes,
  Notice,
  searchStatuses,
  sources,
  usd,
  when,
  type Apify,
} from "./common";
import s from "./prospecting.module.css";

export function SearchPanel({
  data,
  manage,
  onChange,
  onOpen,
}: {
  data: Apify;
  manage: boolean;
  onChange: () => void;
  onOpen: (id: string) => void;
}) {
  const [selected, setSelected] = useState<(keyof typeof sources)[]>(["maps"]);
  const [busy, setBusy] = useState(false);
  const [consented, setConsented] = useState(false);
  const [mode, setMode] = useState<keyof typeof modes>("review");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const payload = {
      op: "search",
      approvedChargeUsd: data.maxChargeUsd,
      query: String(f.get("query")).trim(),
      location: String(f.get("location")).trim(),
      service: String(f.get("service")).trim(),
      sources: selected,
      limit: Number(f.get("limit")),
      mode,
      cadence: f.get("cadence"),
      consent: f.get("consent") === "on",
      urls: String(f.get("urls") || "")
        .split(/\s+/)
        .filter(Boolean),
    };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const signature = JSON.stringify(payload);
      if (attempt.current?.payload !== signature)
        attempt.current = { payload: signature, id: crypto.randomUUID() };
      await api("/api/prospecting/apify", {
        ...payload,
        requestId: attempt.current.id,
      });
      attempt.current = null;
      setConsented(false);
      setNotice(
        "Busca adicionada à fila. Acompanhe os resultados no histórico.",
      );
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function stop(id: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/api/prospecting/apify", { op: "stop", id });
      onChange();
      setNotice("Recorrência interrompida.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.split}>
      <form
        onSubmit={submit}
        className={s.panel}
        onChange={(e) => {
          if (e.target.getAttribute("name") !== "consent") setConsented(false);
        }}
      >
        <h2>Nova busca de empresas</h2>
        {!data.configured && (
          <div className={s.notice}>
            Conecte o Apify para pesquisar empresas.{" "}
            {manage && (
              <Link className={s.link} href="/settings/modules/prospecting">
                Configurar módulo
              </Link>
            )}
          </div>
        )}
        <div className={s.grid}>
          <Field label="Segmento ou termo de busca">
            <input
              name="query"
              minLength={2}
              maxLength={160}
              required
              placeholder="Ex.: clínicas odontológicas"
            />
          </Field>
          <Field label="Cidade ou região">
            <input
              name="location"
              maxLength={160}
              placeholder="Ex.: Porto Alegre, RS"
            />
          </Field>
        </div>
        <Field label="Serviço a oferecer">
          <input
            name="service"
            minLength={2}
            maxLength={160}
            required
            placeholder="Ex.: criação de site"
          />
        </Field>
        <fieldset>
          <legend className={s.legend}>Fontes da pesquisa</legend>
          <div className={s.chips}>
            {Object.entries(sources).map(([key, label]) => {
              const k = key as keyof typeof sources;
              return (
                <button
                  type="button"
                  key={k}
                  aria-pressed={selected.includes(k)}
                  onClick={() => {
                    setConsented(false);
                    setSelected((old) =>
                      old.includes(k)
                        ? old.filter((x) => x !== k)
                        : [...old, k],
                    );
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>
        <details>
          <summary className="cursor-pointer text-sm text-brand-ink">
            Pesquisar URLs específicas
          </summary>
          <Field label="URLs públicas, uma por linha">
            <textarea name="urls" rows={2} placeholder="https://…" />
          </Field>
        </details>
        <div className={s.grid}>
          <Field label="Resultados por fonte">
            <input
              type="number"
              name="limit"
              min={1}
              max={data.maxResults}
              defaultValue={Math.min(10, data.maxResults)}
              required
            />
          </Field>
          <Field label="Frequência">
            <select name="cadence">
              {Object.entries(cadences).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Abordagem">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as keyof typeof modes)}
          >
            {Object.entries(modes).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {mode === "auto" && (
          <p className={s.meta}>
            O envio depende da política do módulo, da permissão do contato e de
            uma conexão disponível.
          </p>
        )}
        <p className={s.meta}>
          Orçamento mensal: {usd(data.monthlyBudgetUsd)} · Comprometido no mês:{" "}
          {usd(data.reservedUsd)}
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input
            className="mt-1"
            name="consent"
            type="checkbox"
            checked={consented}
            onChange={(e) => setConsented(e.target.checked)}
            required
          />
          <span>
            Autorizo a pesquisa nas fontes selecionadas, com custo máximo de{" "}
            <strong>{usd(data.maxChargeUsd * selected.length)}</strong> por
            execução.
          </span>
        </label>
        <Notice message={error} error />
        <Notice message={notice} />
        <div>
          <Button disabled={busy || !selected.length || !data.configured}>
            <Search size={16} />
            {busy ? "Aguarde…" : "Iniciar busca"}
          </Button>
        </div>
      </form>
      <section className={s.panel}>
        <h2>Histórico de buscas</h2>
        {!data.searches.length && (
          <p className={s.empty}>
            As buscas realizadas pela equipe aparecerão aqui.
          </p>
        )}
        {data.searches.map((item) => (
          <article key={item.id} className={s.record}>
            <div className={s.row}>
              <strong>{item.query}</strong>
              <Badge
                variant={item.status === "failed" ? "destructive" : "secondary"}
              >
                {searchStatuses[item.status]}
              </Badge>
            </div>
            <p className={s.meta}>
              {item.location} · {item.service} · {when(item.createdAt)}
            </p>
            <p className={s.meta}>
              {item.sources.map((k) => sources[k]).join(", ")} · {item.found}{" "}
              resultados
            </p>
            {item.cadence !== "once" && (
              <p className={s.meta}>
                {cadences[item.cadence]}
                {item.active && item.nextAt
                  ? " · Próxima execução em " + when(item.nextAt)
                  : " · Inativa"}
              </p>
            )}
            <Notice message={item.error} error />
            <div className={s.actions}>
              <button
                type="button"
                className={buttonVariants({ size: "sm", variant: "outline" })}
                onClick={() => onOpen(item.id)}
              >
                Ver empresas
              </button>
              {item.cadence !== "once" && item.active && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void stop(item.id)}
                >
                  Interromper recorrência
                </Button>
              )}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
