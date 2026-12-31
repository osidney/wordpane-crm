"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeft, ChevronLeft, ChevronRight, CircleCheck, FlaskConical, Landmark, Plus,
  ReceiptText, RefreshCw, Search, Settings2, Unplug,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageControls } from "@/components/ui/page-controls";
import { PageHeader } from "@/components/ui/page-header";
import { formFieldClass } from "@/components/ui/form-field";
import type { InterChargeView, InterDashboardData } from "@/lib/inter";
import { formatMoneyCents } from "@/lib/money";
import { ChargeDetails } from "./details";
import { NewCharge } from "./new-charge";
import { InterSettings } from "./settings";
import { Alert, ChargeStatus, dateLabel, environmentLabel, labels, useQuery } from "./shared";
import s from "./inter.module.css";

type Dialog = { type: "details"; id: string; row?: InterChargeView } | { type: "new"; contact: string };

export function InterDashboard({ finance, configure, create, contact, charge }: {
  finance: boolean;
  configure: boolean;
  create: boolean;
  contact: string;
  charge: string;
}) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [setup, setSetup] = useState(configure);
  const [dialog, setDialog] = useState<Dialog | null>(
    charge ? { type: "details", id: charge } : create ? { type: "new", contact } : null,
  );
  const params = new URLSearchParams({ page: String(page) });
  if (query.trim()) params.set("q", query.trim());
  if (state) params.set("state", state);
  const { data, loading, error } = useQuery<InterDashboardData>(
    "/api/inter?" + params, revision, query ? 280 : 0,
  );
  const { connection, canWrite, canConfigure, local, fiscal } = data ?? {};
  const inSettings = setup && canConfigure && !local;
  const canCreate = canWrite && (!!connection || local);
  const refresh = () => setRevision((value) => value + 1);
  const reset = () => { setQuery(""); setPage(1); setState(""); };
  function switchTab(open: boolean) {
    setSetup(open);
    setDialog(null);
    window.history.replaceState(null, "", open ? "/banco-inter?configurar=1" : "/banco-inter");
  }
  function openNew() {
    switchTab(false);
    setDialog({ type: "new", contact: "" });
  }
  const pages = data ? Math.ceil(data.total / data.pageSize) : 0;
  const connectionBadge = data && (
    <Badge variant={local || connection?.environment === "sandbox" ? "warning" : connection ? "success" : "secondary"} className="gap-1.5">
      {local || connection?.environment === "sandbox" ? <FlaskConical size={14} aria-hidden /> :
        connection ? <CircleCheck size={14} aria-hidden /> : <Unplug size={14} aria-hidden />}
      {local || connection ? environmentLabel(connection?.environment ?? "sandbox", !!local) : "Sem conexão"}
      {!local && connection?.accountEnd && " · Conta •••• " + connection.accountEnd}
    </Badge>
  );

  return (
    <div className={s.page}>
      <div className={s.stack}>
        <PageHeader
          title="Banco Inter Empresas"
          description="Gere cobranças por boleto e Pix e acompanhe os recebimentos."
          actions={<>
            {finance && <Link className={buttonVariants({ variant: "outline" })} href="/recorrencias">
              <ArrowLeft size={16} aria-hidden /> Financeiro
            </Link>}
            {canCreate && !inSettings && (
              <Button type="button" onClick={openNew}><Plus size={17} aria-hidden />Nova cobrança</Button>
            )}
          </>}
        />
        <nav className={s.tabs} aria-label="Banco Inter Empresas">
          <button type="button" aria-current={!inSettings ? "page" : undefined} onClick={() => switchTab(false)}>
            <ReceiptText size={16} aria-hidden />Cobranças
          </button>
          {canConfigure && !local && (
            <button type="button" aria-current={inSettings ? "page" : undefined} onClick={() => switchTab(true)}>
              <Settings2 size={16} aria-hidden />Configuração
            </button>
          )}
          {connectionBadge}
        </nav>
        {error && (
          <div className={s.line}>
            <Alert message={error} />
            <Button type="button" variant="outline" onClick={refresh}>Tentar novamente</Button>
          </div>
        )}
        {!data && loading && <Card className="p-5 text-sm text-text-2" role="status">Carregando cobranças…</Card>}
        {data && (
          <>
            {data.local && <p role="note" className={s.warning}>
              <FlaskConical size={18} aria-hidden />
              Demonstração local. Use dados fictícios. O CRM não acessa o banco nem gera cobranças válidas neste ambiente.
            </p>}
            {inSettings ? (
              <InterSettings connection={data.connection} onChange={refresh} onSaved={() => {
                switchTab(false); reset(); refresh();
              }} />
            ) : (
              <>
                {!data.connection && !data.local && (
                  <Card className={s.connection}>
                    <span className={s.icon}><Landmark size={22} aria-hidden /></span>
                    <div>
                      <h2>Conecte sua conta Inter Empresas</h2>
                      <p>{canConfigure
                        ? "Configure as credenciais e o certificado do Inter. Comece pelo Sandbox para validar a integração."
                        : "Peça a um administrador para configurar a conexão antes de emitir uma cobrança."}</p>
                    </div>
                    {canConfigure && <Button type="button" onClick={() => switchTab(true)}>
                      <Settings2 size={16} aria-hidden />Configurar Inter
                    </Button>}
                  </Card>
                )}
                <Card aria-busy={loading}>
                  <div className={s.toolbar}>
                    <h2 className={s.title}>
                      <ReceiptText size={18} aria-hidden />Cobranças
                      <Badge variant="secondary">{data.total}</Badge>
                    </h2>
                    <div className={s.filters}>
                      <label className={s.search}>
                        <Search size={16} aria-hidden />
                        <Input type="search" aria-label="Buscar cobranças" placeholder="Cliente ou referência"
                          value={query} maxLength={100} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
                      </label>
                      <select className={formFieldClass} aria-label="Situação da cobrança" value={state}
                        onChange={(e) => { setState(e.target.value); setPage(1); }}>
                        <option value="">Todas as situações</option>
                        {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                      </select>
                      <Button type="button" variant="outline" aria-label="Atualizar lista" title="Atualizar lista"
                        disabled={loading} onClick={refresh}>
                        <RefreshCw size={16} className={loading ? "animate-spin" : ""} aria-hidden />
                      </Button>
                    </div>
                  </div>
                  {loading ? (
                    <p role="status" className="p-5 text-sm text-text-2">Buscando cobranças…</p>
                  ) : !data.charges.length ? (
                    query || state || page > 1 ? (
                      <EmptyState icon={Search} title="Nenhuma cobrança encontrada"
                        description="Tente outro termo ou altere a situação."
                        action={<Button type="button" variant="outline" onClick={reset}>Limpar filtros</Button>} />
                    ) : (
                      <EmptyState icon={ReceiptText} title="Nenhuma cobrança por aqui"
                        description="As cobranças emitidas pelo CRM e seus pagamentos aparecerão aqui."
                        action={canCreate && <Button type="button" variant="outline" onClick={openNew}>
                          <Plus size={16} aria-hidden />Criar primeira cobrança
                        </Button>} />
                    )
                  ) : (
                    <>
                      <div className={s.columns} aria-hidden>
                        <span>Cliente e cobrança</span><span>Vencimento</span><span>Valor</span>
                        <span>Pagamento</span><span>Situação</span>
                      </div>
                      {data.charges.map((row) => (
                        <button key={row.id} className={s.charge} type="button" aria-haspopup="dialog"
                          onClick={() => setDialog({ type: "details", id: row.id, row })}>
                          <span className={s.name}>
                            <strong>{row.payerName}</strong>
                            <small>{row.reference} · {row.description}</small>
                          </span>
                          <span className={s.due}><span>Vencimento </span>{dateLabel(row.dueDate)}</span>
                          <strong className={s.value}>{formatMoneyCents(row.amountCents, "BRL")}</strong>
                          <span className={s.method}>
                            {row.method === "pix" ? "Pix" : row.method === "boleto" ? "Boleto" : "—"}
                          </span>
                          <span className={s.status}>
                            <ChargeStatus state={row.state} />
                            {row.environment === "sandbox" && !local && <small>Sandbox</small>}
                          </span>
                          <ChevronRight size={17} aria-hidden />
                        </button>
                      ))}
                      {pages > 1 && (
                        <div className="p-3">
                          <PageControls label="Páginas de cobranças" page={page} pages={pages}
                            previous={<button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
                              <ChevronLeft aria-hidden /><span>Anterior</span></button>}
                            next={<button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                              <span>Próxima</span><ChevronRight aria-hidden /></button>} />
                        </div>
                      )}
                    </>
                  )}
                </Card>
              </>
            )}
            {dialog?.type === "new" && canCreate && !inSettings && (
              <NewCharge contact={dialog.contact} local={data.local}
                environment={data.connection?.environment ?? "sandbox"}
                onClose={() => switchTab(false)} onCreated={(row) => {
                  reset();
                  refresh();
                  setDialog({ type: "details", id: row.id, row });
                }} />
            )}
            {dialog?.type === "details" && (
              <ChargeDetails id={dialog.id} initial={dialog.row} canWrite={data.canWrite}
                fiscal={!!fiscal} local={data.local} onRefresh={refresh} onClose={() => switchTab(false)} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
