"use client";
import { useRef, useState } from "react";
import { MapPin, Building2, Monitor } from "lucide-react";
import { SearchDestination } from "./search-destination";
import { SearchSources, readSourceFilters } from "./search-sources";
import { SearchHistory } from "./search-history";
import { SearchSummary } from "./search-summary";
import { sourceIssue } from "@/lib/prospect-source-options";
import { api, cadences, Field, modes, Notice, sources, type Apify, useData } from "./common";
import Link from "next/link";
import type { TeamDirectory } from "@/lib/work-queue";
import type { SpecialistDirectory } from "./specialist-dialog";
import s from "./prospecting.module.css";
import v from "./search.module.css";

export function SearchPanel({
  team,
  data,
  manage,
  version = 0,
  historyOpen,
  onHistoryChange,
  onChange,
  onOpen,
}: {
  data: Apify;
  team: TeamDirectory;
  manage: boolean;
  version?: number;
  historyOpen: boolean;
  onHistoryChange: (open: boolean) => void;
  onChange: () => void;
  onOpen: (id: string, label?: string) => void;
}) {
  const [selected, setSelected] = useState<(keyof typeof sources)[]>(["maps"]);
  const [busy, setBusy] = useState(false);
  // A fila atualiza o orçamento enquanto o formulário está aberto.
  const [approvedChargeUsd, approve] = useState<number | null>(null);
  const consented = approvedChargeUsd === data.maxChargeUsd;
  const setConsented = (accepted: boolean) => approve(accepted ? data.maxChargeUsd : null);
  const specialists = useData<SpecialistDirectory>(manage ? "/api/prospecting/specialists" : null);
  const [specialist, setSpecialist] = useState("");
  const [mode, setMode] = useState<keyof typeof modes | "collect">("collect");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const [region, setRegion] = useState("");
  const [destination, setDestination] = useState("Empresas");
  const [limit, setLimit] = useState(String(Math.min(10, data.maxResults)));
  const [frequency, setFrequency] = useState<keyof typeof cadences>("once");
  const [enrich, setEnrich] = useState(false);
  const assist = mode === "review" || mode === "auto";
  const enrichSites = !!specialist && assist && enrich;
  const requested =
    enrichSites && !selected.includes("website") ? [...selected, "website" as const] : selected;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!consented || busy || !data.configured) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    if (f.get("consent") !== "on") return;
    const filters = readSourceFilters(f);
    const issue = sourceIssue(
      requested,
      String(f.get("query")),
      String(f.get("location")),
      filters,
    );
    if (issue) {
      setNotice("");
      setError(issue);
      return;
    }
    const payload = {
      ...JSON.parse(String(f.get("destination") || "{}")),
      op: "search",
      filters,
      approvedChargeUsd,
      query: String(f.get("query")).trim(),
      location: String(f.get("location")).trim(),
      service: String(f.get("service")).trim(),
      sources: requested,
      limit: Number(f.get("limit")),
      mode: mode === "collect" ? "task" : mode,
      collectOnly: mode === "collect",
      ...(assist &&
        specialist && {
          ...(mode === "auto" && f.get("authorizeMission") === "on" && { authorizeMission: true }),
          specialist: {
            enrichSites,
            id: specialist,
            revision: specialists.data?.revision,
            ownerId: f.get("ownerId"),
          },
        }),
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
      setNotice("Busca adicionada à fila. Acompanhe os resultados no histórico.");
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={v.extractor}>
      <form
        onSubmit={submit}
        className={v.layout}
        onChange={(e) => {
          if (e.target.getAttribute("name") !== "consent") setConsented(false);
        }}
      >
        <div className={v.steps}>
          <section className={v.step} aria-labelledby="search-audience">
            <h2 id="search-audience">
              <span>1</span>Público-alvo
            </h2>
            <div className={v.audience}>
              <Field label="Segmento">
                <div className={v.withIcon}>
                  <Building2 size={17} aria-hidden />
                  <input
                    name="query"
                    minLength={2}
                    maxLength={160}
                    required
                    placeholder="Ex.: clínicas odontológicas"
                  />
                </div>
              </Field>
              <Field label="Cidade ou região">
                <div className={v.withIcon}>
                  <MapPin size={17} aria-hidden />
                  <input
                    name="location"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    required={selected.includes("ifood")}
                    maxLength={160}
                    placeholder="Ex.: Porto Alegre, RS"
                  />
                </div>
              </Field>
              <Field label="Serviço a oferecer">
                <div className={v.withIcon}>
                  <Monitor size={17} aria-hidden />
                  <input
                    name="service"
                    minLength={2}
                    maxLength={160}
                    required
                    placeholder="Ex.: criação de sites"
                  />
                </div>
              </Field>
            </div>
          </section>
          <section className={v.step} aria-labelledby="search-sources">
            <div className={v.stepHeading}>
              <h2 id="search-sources">
                <span>2</span>Fontes da pesquisa
              </h2>
              <small aria-live="polite">
                {requested.length} de {Object.keys(sources).length} fontes
              </small>
            </div>
            <SearchSources
              selected={requested}
              enrichSites={enrichSites}
              toggle={(key) => {
                setConsented(false);
                setSelected((old) =>
                  old.includes(key) ? old.filter((k) => k !== key) : [...old, key],
                );
              }}
            />
          </section>
          <section className={v.step} aria-labelledby="search-settings">
            <h2 id="search-settings">
              <span>3</span>Busca e destino
            </h2>
            <div className={v.pair}>
              <Field label="Resultados por fonte">
                <input
                  name="limit"
                  type="number"
                  min={1}
                  max={data.maxResults}
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                  required
                />
              </Field>
              <Field label="Frequência">
                <select
                  name="cadence"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as keyof typeof cadences)}
                >
                  {Object.entries(cadences).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <SearchDestination
              manage={manage}
              team={team}
              automatic={mode === "review" && !!specialist}
              onRulesChange={() => setConsented(false)}
              onListChange={(name) => {
                setDestination(name);
                setConsented(false);
              }}
              afterExtraction={
                <Field label="Após a extração">
                  <select
                    value={mode}
                    onChange={(e) => {
                      setConsented(false);
                      setEnrich(false);
                      setMode(e.target.value as typeof mode);
                    }}
                  >
                    <option value="collect">Apenas extrair</option>
                    {Object.entries(modes).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </Field>
              }
            />
            {assist && !!specialists.data?.agents.length && (
              <>
                <div className={s.grid}>
                  <Field label="Agente de qualificação">
                    <select
                      value={specialist}
                      onChange={(e) => {
                        setConsented(false);
                        setEnrich(false);
                        setSpecialist(e.target.value);
                      }}
                    >
                      <option value="">Análise padrão</option>
                      {specialists.data.agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} · {a.role}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {specialist && (
                    <Field label="Vendedor para novas empresas">
                      <select required name="ownerId" defaultValue={team.current}>
                        {team.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                </div>
                {specialist && (
                  <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
                    <input
                      type="checkbox"
                      checked={enrich}
                      className="mt-1"
                      onChange={(e) => {
                        setConsented(false);
                        setEnrich(e.target.checked);
                      }}
                    />
                    <span>
                      <strong className="block">Enriquecer pelos sites antes de qualificar</strong>
                      <span className={s.meta}>
                        Inclui a fonte Sites uma vez no orçamento. Consulta os sites identificados
                        na busca, até o limite por fonte. Escolha ao menos uma outra fonte e remova
                        URLs de sites manuais. Se faltar um site ou a coleta falhar, o agente usa os
                        dados disponíveis.
                      </span>
                    </span>
                  </label>
                )}
                {enrichSites && requested.length < 2 && (
                  <Notice error message="Selecione outra fonte além de Sites." />
                )}
                {specialist && (
                  <p className={s.meta}>
                    Novas abordagens usam o perfil publicado e consomem créditos de IA.{" "}
                    {mode === "review" && "Revise os rascunhos em Abordagens antes de enviar."} Uma
                    mudança de versão da equipe exige nova seleção.
                  </p>
                )}
              </>
            )}
            {mode === "auto" && (
              <div className="grid gap-2 rounded-xl border border-brand-ink/20 bg-brand-ink/5 p-4 text-sm">
                <strong>{specialist ? "Missão de prospecção" : "Abordagem automática"}</strong>
                <p>
                  O CRM pesquisa as fontes escolhidas a cada execução e analisa novas empresas. Cada
                  fonte usa uma ação de pesquisa.{" "}
                  {specialist &&
                    "Apenas empresas com alta aderência e evidências seguem para envio."}
                </p>
                <p>
                  A primeira abordagem exige autorização registrada para o WhatsApp, sem recusa,
                  conversa anterior ou oportunidade aberta. Na API oficial, o modelo aprovado
                  substitui o texto da IA.
                </p>
                <p>
                  Confira as empresas bloqueadas em Abordagens. Acompanhe as respostas na Caixa de
                  entrada e interrompa a recorrência pelo histórico de buscas.
                </p>
                {manage && (
                  <div className="flex flex-wrap gap-3">
                    <Link href="/settings/modules/prospecting" className={s.link}>
                      Configurar envio
                    </Link>
                    <Link href="/agent/autonomia?area=prospecting" className={s.link}>
                      Revisar limites de autonomia
                    </Link>
                  </div>
                )}
                {specialist && (
                  <label className="flex items-start gap-2 font-medium" key={specialist}>
                    <input type="checkbox" required name="authorizeMission" className="mt-1" />
                    Autorizo o especialista a qualificar e encaminhar abordagens sem aprovação
                    individual nesta missão.
                  </label>
                )}
              </div>
            )}
          </section>
          <p className={s.meta}>
            Use apenas dados públicos permitidos. A extração não autoriza o envio de mensagens.
          </p>
        </div>
        <SearchSummary
          data={data}
          selected={requested}
          region={region}
          destination={destination}
          limit={Number(limit)}
          frequency={frequency}
          manage={manage}
          consented={consented}
          setConsented={setConsented}
          mode={mode}
          mission={mode === "auto" && !!specialist}
          busy={busy}
          enrichSites={enrichSites}
          error={error}
          notice={notice}
          onHistory={() => onHistoryChange(true)}
        />
      </form>
      {historyOpen && (
        <SearchHistory
          data={data}
          version={version}
          specialistRevision={specialists.data?.revision}
          onChange={onChange}
          onOpen={onOpen}
          onClose={() => onHistoryChange(false)}
        />
      )}
    </div>
  );
}
