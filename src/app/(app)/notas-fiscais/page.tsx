import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { FileStack, CircleAlert, FileCheck, Settings2, FilePlus2, ListChecks } from "lucide-react";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { commerceAdmin, fiscalEnabled } from "@/server/commerce-access";
import { labels, settings, receivedCharges } from "@/server/fiscal/service";
import { safeDocument, taxFields } from "@/server/fiscal/provider";
import { manage } from "./actions";
import styles from "./fiscal.module.css";

export const dynamic = "force-dynamic";
const money = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    v / 100,
  );
const feedback: Record<string, string> = {
  salvo: "Configuração salva.",
  rascunho: "Nota criada para revisão. Confira os dados antes de emitir.",
  verificado: "Dados locais conferidos. A autorização depende do emissor.",
  processado: "Histórico atualizado. Confira a situação da nota.",
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    ok?: string;
    erro?: string;
    status?: string;
    q?: string;
    p?: string;
  }>;
}) {
  const viewer = await getSessionOrNull();
  if (!viewer) redirect("/login");
  const org = viewer.organizationId;
  if (!commerceAdmin(viewer) || !(await fiscalEnabled(org))) notFound();
  const params = await searchParams;
  const page = Math.max(1, Math.min(10000, parseInt(params.p || "1") || 1));
  const status = Object.hasOwn(labels, params.status ?? "")
    ? params.status!
    : "";
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const local = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const pg = getSql();
  const c = await settings(org);
  const env = c?.environment ?? "sandbox";
  const [contacts, charges, stats, rows] = await Promise.all([
    c
      ? pg`select id,name from contact where organization_id=${org} and archived_at is null order by name limit 1000`
      : [],
    c ? receivedCharges(org, env) : [],
    pg`select count(*) as total,count(*) filter(where state='review') as review,count(*) filter(where state='issued') as issued,count(*) filter(where state in ('error','unknown')) as errors from fiscal_invoice where organization_id=${org} and environment=${env}`,
    pg`select f.*,c.name,to_char(f.created_at at time zone 'America/Sao_Paulo','DD/MM/YYYY') as dated from fiscal_invoice f join contact c on c.organization_id=f.organization_id and c.id=f.contact_id where f.organization_id=${org} and f.environment=${env} and (${status}='' or f.state=${status}) and concat_ws(' ',c.name,f.title,f.number,f.payment_ref,f.id) ilike ${"%" + q + "%"} order by f.created_at desc,f.id limit 21 offset ${(page - 1) * 20}`,
  ]);
  const hidden = (
    <>
      <input type="hidden" name="environment" value={env} />
      <input type="hidden" name="provider" value={c?.provider ?? ""} />
    </>
  );
  const link = (p: number) =>
    "/notas-fiscais?" + new URLSearchParams({ q, status, p: String(p) });
  return (
    <div className={styles.page}>
      <div className={styles.stack}>
        <PageHeader
          icon={FileCheck}
          title="Notas fiscais"
          description="Emita e acompanhe as notas fiscais de serviço."
          actions={
            <span className="rounded-xl bg-brand-tint px-3 py-2 font-semibold text-brand-text">
              {c?.provider === "asaas" ? "Asaas · " : c ? "Notaas · " : ""}
              {env === "sandbox" ? "Homologação" : "Produção"}
            </span>
          }
        />
        {params.erro ? (
          <p
            role="alert"
            className="rounded-xl bg-warning-tint p-3 text-warning-text"
          >
            {String(params.erro).slice(0, 220)}
          </p>
        ) : params.ok && Object.hasOwn(feedback, params.ok) ? (
          <p
            role="status"
            className="rounded-xl bg-brand-tint p-3 text-brand-text"
          >
            {feedback[params.ok]}
          </p>
        ) : null}
        <MetricGrid>
          <Metric icon={FileStack} tone="blue" label="Notas no ambiente" value={stats[0]?.total ?? 0} />
          <Metric icon={ListChecks} tone="violet" label="Para revisar" value={stats[0]?.review ?? 0} />
          <Metric icon={FileCheck} tone="brand" label="Autorizadas" value={stats[0]?.issued ?? 0} />
          <Metric icon={CircleAlert} tone="amber" label="Com pendências" value={stats[0]?.errors ?? 0} />
        </MetricGrid>
        <details className={styles.panel} open={!c}>
          <summary>
            <Settings2 size={18} />
            Configuração fiscal
          </summary>
          <form action={manage} className={styles.body}>
            <input type="hidden" name="action" value="config" />
            <p className={styles.hint}>
              {local
                ? "Demonstração local. Use dados fictícios e deixe a chave em branco. O envio externo está bloqueado."
                : "Complete o cadastro fiscal, certificado e a configuração municipal no emissor. Confirme os parâmetros com sua contabilidade."}
            </p>
            <div className={styles.columns}>
              <label>
                Emissor
                <select name="provider" defaultValue={c?.provider ?? "asaas"}>
                  <option value="asaas">Asaas · conexão financeira</option>
                  <option value="notaas">Notaas · conexão independente</option>
                </select>
              </label>
              <label>
                Ambiente
                <select name="environment" defaultValue={env}>
                  <option value="sandbox">Homologação</option>
                  {!local && <option value="production">Produção</option>}
                </select>
              </label>
              <label>
                Chave do Notaas
                <input
                  name="key"
                  type="password"
                  autoComplete="new-password"
                  disabled={local}
                  placeholder={
                    c?.[env]
                      ? "Salva · deixe em branco para manter"
                      : "Somente para o Notaas"
                  }
                />
              </label>
            </div>
            <div className={styles.columns}>
              <label>
                Nome do serviço
                <input
                  required
                  name="service"
                  defaultValue={c?.service}
                  maxLength={150}
                />
              </label>
              <label>
                Código do serviço
                <input
                  required
                  name="code"
                  defaultValue={c?.code}
                  maxLength={50}
                />
              </label>
            </div>
            <small>
              Asaas usa o código municipal ou o ID da lista. Notaas usa o código
              nacional de seis dígitos e as regras tributárias do projeto. Na
              homologação do Notaas, apenas a validação é solicitada.
            </small>
            <label>
              <input type="checkbox" name="useId" defaultChecked={c?.useId} />
              Usar o ID do serviço municipal no Asaas
            </label>
            <details className={styles.panel} open={c?.provider !== "notaas"}>
              <summary>Tributos do Asaas</summary>
              <div className={styles.body}>
                <small>
                  Confirme a retenção e as alíquotas com a contabilidade.
                  Informe zero quando aplicável.
                </small>
                <label>
                  ISS retido pelo tomador
                  <select
                    name="retention"
                    defaultValue={
                      typeof c?.taxes.retainIss === "boolean"
                        ? c.taxes.retainIss
                          ? "sim"
                          : "nao"
                        : ""
                    }
                  >
                    <option value="">Selecione</option>
                    <option value="sim">Sim</option>
                    <option value="nao">Não</option>
                  </select>
                </label>
                <div className={styles.columns}>
                  {taxFields.map((key) => (
                    <label key={key}>
                      {key.toUpperCase()} (%)
                      <input
                        type="number"
                        name={key}
                        min={0}
                        max={100}
                        step="any"
                        defaultValue={String(c?.taxes[key] ?? "")}
                      />
                    </label>
                  ))}
                </div>
                <label>
                  Outros campos fiscais · JSON opcional
                  <textarea
                    name="taxes"
                    rows={2}
                    defaultValue={
                      c
                        ? JSON.stringify(
                            Object.fromEntries(
                              Object.entries(c.taxes).filter(
                                ([key]) =>
                                  !["retainIss", ...taxFields].includes(key),
                              ),
                            ),
                          )
                        : ""
                    }
                    placeholder="{}"
                  />
                </label>
              </div>
            </details>
            <label>
              <input
                type="checkbox"
                name="automatic"
                defaultChecked={c?.automatic}
              />
              Emitir automaticamente após pagamento de contratos elegíveis
            </label>
            {!local && (
              <label>
                <input type="checkbox" name="confirm" />
                Confirmo a configuração para emissões reais em produção
              </label>
            )}
            <div className={styles.row}>
              <Button>Salvar configuração</Button>
            </div>
          </form>
        </details>
        {c && (
          <details className={styles.panel}>
            <summary>
              <FilePlus2 size={18} />
              Nova nota fiscal
            </summary>
            <div className={styles.body}>
              {charges.length > 0 && (
                <form action={manage} className={styles.body}>
                  {hidden}
                  <input type="hidden" name="action" value="charge" />
                  <label>
                    Cobrança recebida
                    <select name="charge" required defaultValue="">
                      <option value="">Selecionar cobrança</option>
                      {charges.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.contractId ? "Contrato" : "Avulsa"} · {a.name} ·{" "}
                          {a.description} · {money(a.amount)} ·{" "}
                          {a.due.split("-").reverse().join("/")} · {a.asaasId}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className={styles.row}>
                    <Button>Vincular cobrança</Button>
                  </div>
                </form>
              )}
              <form action={manage} className={styles.body}>
                {hidden}
                <input type="hidden" name="action" value="manual" />
                <input type="hidden" name="request" value={randomUUID()} />
                <strong>Emissão avulsa</strong>
                <div className={styles.columns}>
                  <label>
                    Cliente
                    <select name="contact" required defaultValue="">
                      <option value="">Selecione o tomador</option>
                      {contacts.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Valor (R$)
                    <input
                      type="number"
                      name="amount"
                      min="0.01"
                      step="0.01"
                      required
                    />
                  </label>
                </div>
                <label>
                  Descrição do serviço
                  <textarea required name="description" maxLength={1500} />
                </label>
                <small>
                  O Asaas requer um pagador vinculado ao contato. Para o Notaas,
                  complete a ficha de faturamento.
                </small>
                <div className={styles.row}>
                  <Button>Criar para revisão</Button>
                </div>
              </form>
            </div>
          </details>
        )}
        <section className={styles.panel}>
          <h2 className={styles.title}>
            <ListChecks size={18} />
            Histórico de notas
          </h2>
          <form className={styles.body}>
            <div className={styles.columns}>
              <label>
                Buscar
                <input
                  name="q"
                  defaultValue={q}
                  placeholder="Cliente, serviço, número ou referência"
                />
              </label>
              <label>
                Situação
                <select name="status" defaultValue={status}>
                  <option value="">Todas as situações</option>
                  {Object.entries(labels).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className={styles.row}>
              <Button variant="outline">Filtrar notas</Button>
            </div>
          </form>
          {!rows.length && (
            <p className="p-6 text-center text-sm text-text-2">
              Nenhuma nota encontrada neste ambiente.
            </p>
          )}
          {rows.slice(0, 20).map((r) => (
            <article key={r.id} className={styles.body}>
              <div className={styles.row}>
                <div>
                  <strong>{r.title}</strong>
                  <br />
                  <small>
                    {r.name} · {r.dated} ·{" "}
                    {r.provider === "asaas" ? "Asaas" : "Notaas"}
                  </small>
                </div>
                <strong>{money(r.amount)}</strong>
                <span className="rounded-lg bg-subtle px-3 py-2 text-sm font-semibold">
                  {labels[r.state]} {r.number && " · " + r.number}
                </span>
              </div>
              {r.reason && (
                <p className="text-sm text-warning-text">{r.reason}</p>
              )}
              <details>
                <summary>Dados e ações da nota</summary>
                <div className={styles.body}>
                  <small className="break-all">
                    Serviço {r.config.code} · {r.config.service}
                    <br />
                    Referência {r.id}
                    <br />
                    Origem {r.payment_ref}
                    {r.contract_id && " · Contrato " + r.contract_id}
                    {r.remote_id && " · Emissor " + r.remote_id}
                  </small>
                  <form action={manage} className={styles.body}>
                    <input type="hidden" name="id" value={r.id} />
                    {r.state === "review" && (
                      <>
                        <div className={styles.row}>
                          <Button
                            formNoValidate
                            variant="outline"
                            name="action"
                            value="verify"
                          >
                            Conferir dados locais
                          </Button>
                          <Button
                            formNoValidate
                            variant="outline"
                            name="action"
                            value="refresh"
                          >
                            Aplicar configuração atual
                          </Button>
                        </div>
                        {!local && (
                          <>
                            <label>
                              <input name="confirm" type="checkbox" required />
                              Confirmo a emissão em{" "}
                              {env === "sandbox" ? "homologação" : "produção"}.
                            </label>
                            <div className={styles.row}>
                              <Button name="action" value="issue">
                                {env === "sandbox" && r.provider === "notaas"
                                  ? "Validar no Notaas"
                                  : "Solicitar emissão"}
                              </Button>
                            </div>
                          </>
                        )}
                      </>
                    )}
                    {r.remote_id && (
                      <div className={styles.row}>
                        <Button
                          name="action"
                          value="status"
                          formNoValidate
                          variant="outline"
                        >
                          Consultar situação
                        </Button>
                        {(safeDocument(r.pdf) || r.provider === "notaas") && (
                          <a
                            href={
                              safeDocument(r.pdf) ??
                              "/notas-fiscais/documento?id=" +
                                r.id +
                                "&format=pdf"
                            }
                            target="_blank"
                            rel="noreferrer"
                          >
                            PDF
                          </a>
                        )}
                        {(safeDocument(r.xml) || r.provider === "notaas") && (
                          <a
                            href={
                              safeDocument(r.xml) ??
                              "/notas-fiscais/documento?id=" +
                                r.id +
                                "&format=xml"
                            }
                            target="_blank"
                            rel="noreferrer"
                          >
                            XML
                          </a>
                        )}
                      </div>
                    )}
                    {!local && r.state === "issued" && (
                      <>
                        <label>
                          Justificativa de cancelamento
                          <input
                            minLength={15}
                            maxLength={255}
                            required
                            name="reason"
                          />
                        </label>
                        <label>
                          <input type="checkbox" name="confirm" required />
                          Confirmo a solicitação de cancelamento
                        </label>
                        <div className={styles.row}>
                          <Button
                            variant="destructive"
                            name="action"
                            value="cancel"
                          >
                            Solicitar cancelamento
                          </Button>
                        </div>
                      </>
                    )}
                  </form>
                </div>
              </details>
            </article>
          ))}
          <div className={styles.body}>
            <nav className={styles.row}>
              <PageControls page={page}
                previous={page > 1 && <a href={link(page - 1)}><PageLeft aria-hidden/><span>Anterior</span></a>}
                next={rows.length > 20 && <a href={link(page + 1)}><span>Próxima</span><PageRight aria-hidden/></a>} />
            </nav>
          </div>
        </section>
      </div>
    </div>
  );
}
