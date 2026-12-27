"use client";
import { MaskedInput } from "@/components/ui/masked-input";
import { PageHeader } from "@/components/ui/page-header";
import { CampaignDirectory } from "./campaign-directory";
import { initialFilters, type DirectoryFilters } from "./directory";
import type { HistoryFilter } from "@/lib/campaign-report";
import { Report } from "./report";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChartColumn, FileText, Layers3, Megaphone, Plus, RefreshCw, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { UazapiInteractive } from "@/components/inbox/uazapi-interactive";
import { emptySegment } from "@/lib/wa-campaign";
import { Editor, FilterFields } from "./editor";
import { request, type Overview, type CampaignRow } from "./types";
import "./workspace.css";
export function CampaignWorkspace({ initialId, canEdit, canSuggest, canCompareSales }: {
  initialId?: string; canEdit: boolean; canSuggest: boolean; canCompareSales: boolean;
}) {
  const draftToOpen = useRef<string | undefined>(undefined);
  const [campaignFilters, setCampaignFilters] = useState<DirectoryFilters>(initialFilters);
  const [resultFilters, setResultFilters] = useState<DirectoryFilters>(initialFilters);
  const [reportStatus, setReportStatus] = useState<HistoryFilter | "attention">("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const opened = useRef(false);
  const [data, D] = useState<Overview | null>(null),
    [version, V] = useState(0),
    [tab, T] = useState("Campanhas"),
    [editing, E] = useState<CampaignRow | null | undefined>(),
    [report, R] = useState<CampaignRow | null>(null),
    [err, N] = useState(""),
    [busy, B] = useState(false);
  const [segment, S] = useState(emptySegment),
    [name, Name] = useState(""),
    [phone, Phone] = useState(""),
    [permission, Perm] = useState("allow"),
    [source, Source] = useState("");
  const refresh = () => {
    setLoading(true);
    setLoadError("");
    V(v => v + 1);
  };
  const changeTab = (tab: string) => {
    draftToOpen.current = undefined;
    T(tab);
    E(undefined);
    R(null);
    N("");
  };
  const createCampaign = () => {
    changeTab("Campanhas");
    E(null);
  };
  useEffect(() => {
    let alive = true;
    request<Overview>()
      .then((d) => {
        if (!alive) return;
        D(d);
        if (draftToOpen.current) {
          const draft = d.campaigns.find(c => c.id === draftToOpen.current && c.state === "draft");
          draftToOpen.current = undefined;
          if (draft && canEdit) {
            E(draft);
            N("Cópia salva como rascunho. Confira a conexão, o público e a data de início.");
          } else N("Não foi possível abrir a cópia. Consulte os rascunhos.");
        } else if (initialId && !opened.current) {
          opened.current = true;
          const row = d.campaigns.find((c) => c.id === initialId);
          if (!row) N("Esta campanha está indisponível.");
          else if (row.state === "draft") {
            if (canEdit) E(row);
            else N("Sua conta pode consultar campanhas, mas não editar rascunhos.");
          }
          else R(row);
        }
      })
      .catch((e) => {
        if (!alive) return;
        setLoadError(draftToOpen.current
          ? "Cópia salva. Atualize a lista para consultar os rascunhos."
          : e.message);
        draftToOpen.current = undefined;
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => {
      alive = false;
    };
  }, [version, initialId, canEdit]);
  const run = async (fn: () => Promise<void>) => {
    B(true);
    N("");
    try {
      await fn();
      refresh();
    } catch (e) {
      N(e instanceof Error ? e.message : "Falha na operação.");
    } finally {
      B(false);
    }
  };
  const editingId = editing === null ? "new" : editing?.id;
  const reportId = report?.id;
  const viewport = useRef<HTMLElement>(null);
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
  }, [tab, reportId, editingId]);
  const results = tab === "Resultados";
  const overview = tab === "Campanhas" || results;
  const currentReport = data?.campaigns.find(c => c.id === report?.id) ?? report;
  if (data && editing !== undefined && tab === "Campanhas") {
    return (
      <main className="campaign-page" ref={viewport}>
        <div className="campaign-wrap">
          {err && <p role="status" className="campaign-review">{err}</p>}
          <Editor canSuggest={canSuggest} canCompareSales={canCompareSales} key={editing?.id || "new"} data={data} row={editing} refresh={refresh} close={() => { E(undefined); N(""); }} />
        </div>
      </main>
    );
  }
  return (
    <main className="campaign-page" ref={viewport}>
      <div className="campaign-wrap">
        <div className="wp-workbar">
          <PageHeader title="Campanhas" icon={Megaphone}
            description={canEdit ? "Organize os envios de WhatsApp e acompanhe as respostas." : "Consulte os envios de WhatsApp e as respostas da equipe."}
            actions={<>
              {!report && <Button aria-label="Atualizar campanhas" title="Atualizar campanhas" variant="outline"
                onClick={refresh} disabled={busy || loading}>
                <RefreshCw className={loading ? "motion-safe:animate-spin" : undefined} size={15} />
              </Button>}
              {canEdit && <Button disabled={!data || busy || loading} onClick={createCampaign}>
                <Plus size={16} />Nova campanha
              </Button>}
            </>}
          />
          {data && (
            <nav className="campaign-tabs" aria-label="Áreas de campanhas">
              {([["Campanhas", Megaphone], ["Públicos", Users], ["Modelos", FileText], ["Resultados", ChartColumn]] as const).map(([t, Icon]) => (
                <button key={t} aria-pressed={t === tab} onClick={() => changeTab(t)}>
                  <Icon size={16} aria-hidden /> {t}
                </button>
              ))}
            </nav>
          )}
        </div>
        {err && <p role="status" className="campaign-review">{err}</p>}
        {loadError && <p role="alert" className="campaign-review">{loadError}
          <Button variant="outline" onClick={refresh}>Tentar novamente</Button>
        </p>}
        {!data && loading && <p role="status">Carregando campanhas…</p>}
        {data && (
          <>
            {overview && (currentReport ? (
              <Report canSuggest={canSuggest} key={currentReport.id} row={currentReport} initialStatus={reportStatus}
                back={() => { R(null); refresh(); }} />
            ) : (
              <CampaignDirectory data={data} results={results} canEdit={canEdit} busy={busy || loading}
                filters={results ? resultFilters : campaignFilters}
                onChange={results ? setResultFilters : setCampaignFilters}
                showTab={changeTab} onEdit={E}
                onReport={(row, status = "all") => { setReportStatus(status); R(row); }}
                onAction={(row, op) => void run(async () => {
                  const result = await request<{draftId?: string}>("", {op, id: row.id});
                  if (op === "duplicate") draftToOpen.current = result.draftId;
                })} />
            ))}
            {tab === "Públicos" && (
              <>
                <section className="campaign-panel">
                  <div className="campaign-heading">
                    <h2><span className="campaign-editor-icon"><Layers3 aria-hidden /></span>Públicos salvos <span className="wp-count">{data.segments.length}</span></h2>
                  </div>
                  {!data.segments.length && <p>Nenhum público salvo.</p>}
                  <div className="campaign-segments">
                  {data.segments.map((f) => canEdit ? (
                    <button
                      className="campaign-chip"
                      aria-pressed={name === f.name}
                      key={f.id}
                      onClick={() => {
                        S(f.filters);
                        Name(f.name);
                      }}
                    >
                      {f.name}
                    </button>
                  ) : <span key={f.id} className="campaign-chip">{f.name}</span>)}
                  </div>
                  {canEdit && <>
                  <label>
                    Nome do público
                    <input
                      placeholder="Ex.: Propostas sem resposta"
                      value={name}
                      onChange={(e) => Name(e.target.value)}
                    />
                  </label>
                  <FilterFields data={data} value={segment} onChange={S} />
                  <Button
                    disabled={busy || !name.trim()}
                    onClick={() =>
                      void run(async () => {
                        await request("", {
                          op: "segment",
                          name,
                          filters: segment,
                        });
                        N("Público salvo.");
                      })
                    }
                  >
                    Salvar público
                  </Button>
                  </>}
                </section>
                {canEdit && <section className="campaign-panel">
                  <h2><span className="campaign-editor-icon"><Users aria-hidden /></span>Permissão de contato</h2>
                  <p>
                    Registre a origem da autorização para campanhas. O cliente
                    também pode responder SAIR pelo WhatsApp.
                  </p>
                  <div className="campaign-fields">
                    <label>
                      Telefone com DDI
                      <MaskedInput mask="international" type="tel"
                        value={phone}
                        onChange={(e) => Phone(e.target.value)}
                      />
                    </label>
                    <label>
                      Permissão
                      <select
                        value={permission}
                        onChange={(e) => Perm(e.target.value)}
                      >
                        <option value="allow">Autorizou campanhas</option>
                        <option value="deny">Descadastrado</option>
                      </select>
                    </label>
                    <label>
                      Origem da autorização ou solicitação
                      <input
                        value={source}
                        onChange={(e) => Source(e.target.value)}
                        placeholder="Ex.: formulário de ofertas de 03/12"
                      />
                    </label>
                  </div>
                  <Button
                    disabled={busy || !phone || source.trim().length < 3}
                    onClick={() =>
                      void run(async () => {
                        await request("", {
                          op: "permission",
                          phone: phone.replace(/\D/g, ""),
                          allowed: permission === "allow",
                          source,
                        });
                        N("Permissão registrada.");
                        Phone("");
                        Source("");
                      })
                    }
                  >
                    Registrar permissão
                  </Button>
                </section>}
              </>
            )}
            {tab === "Modelos" && (
              <section className="campaign-panel">
                <div className="campaign-heading">
                  <h2><span className="campaign-editor-icon"><FileText aria-hidden /></span>Modelos Uazapi <span className="wp-count">{data.models.length}</span></h2>
                  {canEdit && <UazapiInteractive libraryOnly onSent={refresh}
                    catalogAccounts={data.connections.filter(connection=>connection.id.startsWith("uaz:"))
                      .map(connection=>({id:connection.id.slice(4),name:connection.name}))}/>}
                </div>
                {!data.models.length && (
                  <p>
                    Crie um modelo com botões ou carrossel para reutilizar nas
                    campanhas.
                  </p>
                )}
                {data.models.map((m) => (
                  <div className="campaign-report" key={m.id}>
                    <strong>{m.name}</strong>
                    <span>
                      {m.content.type === "buttons" ? "Botões" : "Carrossel"}
                    </span>
                  </div>
                ))}
                <div className="campaign-heading border-t pt-4">
                  <h2><span className="campaign-editor-icon"><FileText aria-hidden /></span>Modelos oficiais de marketing <span className="wp-count">{data.official.length}</span></h2>
                  {canEdit && data.connections.some((c) => c.id === "meta") && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await request("", { op: "sync" });
                          N("Modelos sincronizados.");
                        })
                      }
                    >
                      Sincronizar com a Meta
                    </button>
                  )}
                  {canEdit && <Link className="text-brand-text" href="/settings/templates">
                    Gerenciar modelos
                  </Link>}
                </div>
                {data.official.length ? (
                  data.official.map((m) => (
                    <div className="campaign-report" key={m.id}>
                      <strong>{m.name}</strong>
                      <span>{m.language} · Aprovado</span>
                    </div>
                  ))
                ) : (
                  <p>Nenhum modelo de marketing aprovado disponível.</p>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
