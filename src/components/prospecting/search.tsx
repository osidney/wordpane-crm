"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Clock3,
  History,
  Search,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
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
import a from "./approach.module.css";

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
    <div className={a.searchSplit}>
      <form
        onSubmit={submit}
        className={a.surface}
        onChange={(e) => {
          if (e.target.getAttribute("name") !== "consent") setConsented(false);
        }}
      >
        <header className={a.heading}>
          <span className={a.symbol}>
            <Search size={20} />
          </span>
          <h2>Nova busca de empresas</h2>
        </header>
        <div className={a.body}>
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
          <fieldset className={a.sources}>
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
                    {selected.includes(k) && <Check size={14} aria-hidden />}
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <details className={a.fold}>
            <summary className="cursor-pointer text-sm text-brand-ink">
              Pesquisar URLs específicas
            </summary>
            <Field label="URLs públicas, uma por linha">
              <textarea name="urls" rows={2} placeholder="https://…" />
            </Field>
          </details>
          <h3 className={a.sectionTitle}>
            <SlidersHorizontal size={16} /> Configuração da busca
          </h3>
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
          <Field label="Como abordar as empresas encontradas?">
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
              O envio depende da política do módulo, da permissão do contato e
              de uma conexão disponível.
            </p>
          )}
          <div className={a.budget}>
            <h3>
              <Wallet size={16} /> Orçamento da busca
            </h3>
            <p className={s.meta}>
              Orçamento mensal: {usd(data.monthlyBudgetUsd)} · Comprometido no
              mês: {usd(data.reservedUsd)}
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
          </div>
          <Notice message={error} error />
          <Notice message={notice} />
          <div>
            <Button disabled={busy || !selected.length || !data.configured}>
              <Search size={16} />
              {busy ? "Aguarde…" : "Iniciar busca"}
            </Button>
          </div>
        </div>
      </form>
      <section className={a.surface}>
        <header className={a.heading}>
          <span className={a.symbol}>
            <History size={20} />
          </span>
          <h2>Histórico de buscas</h2>
          <span className={a.count}>{data.searches.length}</span>
        </header>
        <div className={a.history}>
          {!data.searches.length && (
            <p className={s.empty}>
              As buscas realizadas pela equipe aparecerão aqui.
            </p>
          )}
          {data.searches.map((item) => (
            <article key={item.id} className={a.historyItem}>
              <div className={s.row}>
                <strong>{item.query}</strong>
                <Badge
                  variant={
                    (
                      {
                        completed: "success",
                        partial: "warning",
                        failed: "destructive",
                        queued: "secondary",
                        running: "outline",
                      } as const
                    )[item.status]
                  }
                >
                  {searchStatuses[item.status]}
                </Badge>
              </div>
              <p className={s.meta}>
                {[item.location, item.service].filter(Boolean).join(" · ")}
              </p>
              <p className={a.metadata}>
                <Clock3 size={13} />
                {when(item.createdAt)}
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
                  Ver empresas <ArrowRight size={14} />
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
        </div>
      </section>
    </div>
  );
}
