"use client";
import { useState } from "react";
import { Globe, Search, ChartColumn, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  siteInsightsAction,
  siteAnalysis,
} from "@/server/marketing/site-actions";
import type {
  SiteQuery,
  SiteResponse,
  SiteReport,
} from "@/server/marketing/site-insights";
import { Head } from "./charts";
import s from "./marketing.module.css";

type Props = { source: SiteQuery["source"]; days: number };
export function SiteInsights(props: Props) {
  return <SitePicker key={props.source} {...props} />;
}
function SitePicker({ source, days }: Props) {
  const [keys, setKeys] = useState<SiteResponse["keys"]>();
  const [key, choose] = useState("");
  const [sites, setSites] = useState<SiteResponse["sites"]>();
  const [accountId, pick] = useState("");
  const [result, show] = useState<{ period: number; report: SiteReport }>();
  const [pending, busy] = useState(false);
  const [error, fail] = useState("");
  const [inspection, inspect] = useState<{ url: string; status: string }>();
  const [summary, setSummary] = useState("");
  const [confirming, confirm] = useState(false);
  const ga = source === "googleanalytics";
  const title = ga ? "Google Analytics 4" : "Google Search Console";
  const report = result?.period === days ? result.report : null;
  async function request(
    kind: "keys" | "sites" | "report" | "inspect",
    url?: string,
  ) {
    if (pending) return;
    fail("");
    busy(true);
    inspect(undefined);
    if (kind !== "inspect") {
      show(undefined);
      setSummary("");
      confirm(false);
    }
    if (kind === "keys" || kind === "sites") {
      setSites(undefined);
      pick("");
    }
    try {
      const response = await siteInsightsAction({
        source,
        days: days === 7 || days === 90 ? days : 30,
        key: kind === "keys" ? undefined : key,
        accountId:
          kind === "report" || kind === "inspect" ? accountId : undefined,
        inspectionUrl: url,
      });
      if (response.error) fail(response.error);
      if (response.keys) {
        setKeys(response.keys);
        choose(response.keys.length === 1 ? response.keys[0]!.id : "");
      }
      if (response.sites) {
        setSites(response.sites);
        pick(response.sites.length === 1 ? response.sites[0]!.id : "");
      }
      if (response.report) show({ period: days, report: response.report });
      if (response.inspection && url)
        inspect({ url, status: response.inspection });
    } catch {
      fail("A conexão foi interrompida. Tente novamente.");
    } finally {
      busy(false);
    }
  }
  return (
    <section className={s.stack} aria-busy={pending}>
      <div className={s.card}>
        <Head title={title} icon={ga ? Globe : Search}>
          <span className={s.badge}>Somente leitura</span>
        </Head>
        <p>
          Consulte{" "}
          {ga
            ? "o tráfego e o engajamento das propriedades GA4"
            : "as pesquisas orgânicas dos sites verificados"}{" "}
          da Zernio. O período de {days} dias se aplica ao site inteiro,
          independentemente dos filtros de anúncios.
        </p>
        <div className={s.row}>
          {keys?.length ? (
            <select
              aria-label="Chave da Zernio"
              disabled={pending}
              value={key}
              onChange={(e) => {
                choose(e.target.value);
                pick("");
                setSites(undefined);
                show(undefined);
                fail("");
              }}
            >
              <option value="">Selecione a chave</option>
              {keys.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          ) : null}
          <Button
            size="sm"
            variant={keys?.length ? "outline" : "default"}
            disabled={pending}
            onClick={() => request("keys")}
          >
            {keys?.length ? (
              <>
                <RefreshCw size={14} />
                Atualizar chaves
              </>
            ) : (
              "Consultar chaves salvas"
            )}
          </Button>
          {key && (
            <Button
              size="sm"
              variant={sites?.length ? "outline" : "default"}
              disabled={pending}
              onClick={() => request("sites")}
            >
              {ga ? "Buscar propriedades" : "Buscar sites"}
            </Button>
          )}
        </div>
        {keys?.length === 0 && (
          <p>
            Confira se a integração Zernio está habilitada e se há uma chave
            salva em Configurações.
          </p>
        )}
        {sites?.length === 0 && (
          <p>
            Não encontramos contas disponíveis. Conecte{" "}
            {ga ? "uma propriedade GA4" : "um site verificado"} no perfil da
            Zernio com acesso de leitura e refaça a busca.
          </p>
        )}
        {sites?.length ? (
          <div className={s.row}>
            <select
              aria-label={ga ? "Propriedade GA4" : "Site verificado"}
              disabled={pending}
              value={accountId}
              onChange={(e) => {
                pick(e.target.value);
                show(undefined);
                fail("");
              }}
            >
              <option value="">Selecione uma propriedade</option>
              {sites.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              disabled={pending || !accountId}
              onClick={() => request("report")}
            >
              {report ? "Atualizar relatório" : "Ver relatório"}
            </Button>
          </div>
        ) : null}
        {pending && <p role="status">Consultando…</p>}
        {error && (
          <div className={s.note} role="alert">
            {error}
          </div>
        )}
      </div>
      {report && (
        <>
          <div className={s.metrics}>
            {report.totals.map((t) => (
              <div className={s.card} key={t.label}>
                <span className={s.metricName}>{t.label}</span>
                <strong className={s.value}>{t.value}</strong>
              </div>
            ))}
          </div>
          <div className={s.note}>
            {report.notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
          <div className={s.card}>
            <div className={s.between}>
              <strong>{ga ? "Otto · Desempenho do site" : "Maya · SEO"}</strong>
              {!confirming && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => confirm(true)}
                >
                  Analisar com IA
                </Button>
              )}
            </div>
            {confirming && (
              <>
                <p>
                  {report.notes[0]?.startsWith("Simulador")
                    ? "Simular análise local sem usar provedores externos?"
                    : "Enviar apenas os quatro totais do período para a IA? Nenhuma página, consulta ou identificação será enviada. Pode haver custo de uso."}
                </p>
                <div className={s.row}>
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={async () => {
                      confirm(false);
                      busy(true);
                      setSummary("");
                      try {
                        setSummary(
                          await siteAnalysis({
                            source,
                            days,
                            values: report.totals
                              .slice(0, 4)
                              .map((t) => t.value),
                            confirmed: true,
                          }),
                        );
                      } catch {
                        setSummary("Não foi possível concluir a análise.");
                      } finally {
                        busy(false);
                      }
                    }}
                  >
                    Confirmar análise
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => confirm(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              </>
            )}
            {summary && (
              <p role="status" style={{ whiteSpace: "pre-line" }}>
                {summary}
              </p>
            )}
          </div>
          <div className={s.two}>
            {report.groups.map((group) => (
              <div key={group.title} className={s.card}>
                <Head title={group.title} icon={ChartColumn} />
                {group.unavailable ? (
                  <p>
                    Falha nesta consulta. Atualize o relatório para tentar
                    novamente.
                  </p>
                ) : (
                  !group.rows.length && <p>Nenhum dado disponível.</p>
                )}
                {group.rows.map((row, i) => (
                  <div className={s.between} key={i}>
                    <div style={{ minWidth: 0 }}>
                      <strong>{row.name}</strong>
                      <p>{row.detail}</p>
                    </div>
                    {row.inspect && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => request("inspect", row.name)}
                      >
                        Ver indexação
                      </Button>
                    )}
                    {inspection?.url === row.name && (
                      <span role="status" className={s.note}>
                        {inspection.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
