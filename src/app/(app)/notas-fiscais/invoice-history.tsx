import Link from "next/link";
import {
  ChevronLeft, ChevronRight, CircleAlert, FileCheck2, Files,
  FileText, ListChecks, Search, Settings2, X,
} from "lucide-react";
import { buttonVariants, Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Metric } from "@/components/ui/metric";
import { PageControls } from "@/components/ui/page-controls";
import { getSql } from "@/lib/db";
import { labels } from "@/server/fiscal/service";
import type { Config } from "@/server/fiscal/provider";
import { money, Environment, Status } from "./invoice-parts";
import styles from "./fiscal.module.css";

const size = 20;
const filters = [
  { key: "", label: "Todas", title: "Total de notas", icon: Files, tone: "blue", stat: "total" },
  { key: "review", label: "Para revisar", title: "Para revisar", icon: ListChecks, tone: "amber", stat: "review" },
  { key: "issued", label: "Autorizadas", title: "Autorizadas", icon: FileCheck2, tone: "brand", stat: "issued" },
  { key: "pendencias", label: "Com pendências", title: "Pendências", icon: CircleAlert, tone: "danger", stat: "errors" },
] as const;

type Scope = {
  org: string;
  env: Config["environment"];
  provider?: Config["provider"];
  q: string;
  status: string;
  page: number;
};

export async function InvoiceHistory({ org, env, provider, q, status, page }: Scope) {
  const pg = getSql();
  const [[stats], rows] = await Promise.all([
    pg`select count(*) as total,
          count(*) filter(where state='review') as review,
          count(*) filter(where state='issued') as issued,
          count(*) filter(where state in ('error','unknown')) as errors
        from fiscal_invoice where organization_id=${org} and environment=${env}`,
    pg`select f.id, f.title, f.number, f.state, f.amount, c.name,
          to_char(f.created_at at time zone 'America/Sao_Paulo','DD/MM/YYYY') as dated,
          count(*) over() as matching
        from fiscal_invoice f
        join contact c on c.organization_id=f.organization_id and c.id=f.contact_id
        where f.organization_id=${org} and f.environment=${env}
          and (${status}='' or f.state=${status}
            or (${status}='pendencias' and f.state in ('error','unknown')))
          and (${q}='' or concat_ws(' ',c.name,f.title,f.number,f.payment_ref,f.id) ilike ${"%" + q + "%"})
        order by f.created_at desc,f.id limit ${size} offset ${(page - 1) * size}`,
  ]);
  const count = Number(rows[0]?.matching ?? 0);
  const pages = Math.ceil(count / size);
  const filtered = !!(q || status || page > 1);
  const link = (nextStatus: string, nextPage = 1, id?: string) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (nextStatus) query.set("status", nextStatus);
    if (nextPage > 1) query.set("p", String(nextPage));
    if (id) query.set("nota", id);
    return "/notas-fiscais" + (query.size ? "?" + query : "");
  };
  return (
    <>
      <div className={styles.metrics}>
        {filters.map(({ key, tone, title, icon, stat }) => (
          <Link
            key={key}
            href={link(key)}
            aria-current={status === key ? "true" : undefined}
          >
            <Metric icon={icon} tone={tone} label={title} value={stats?.[stat] ?? 0} />
          </Link>
        ))}
      </div>
      <section className={styles.panel} aria-labelledby="fiscal-list">
        <div className={styles.toolbar}>
          <div className={styles.row}>
            <h2 id="fiscal-list" className={styles.title}>
              <FileCheck2 size={18} aria-hidden /> Notas de serviço
              {(rows.length > 0 || page === 1) && <span className="wp-count">{count}</span>}
            </h2>
            <Environment env={env} provider={provider} />
          </div>
          <form key={q + "-" + status} className={styles.search} action="/notas-fiscais">
            <label className={styles.find}>
              <Search size={16} aria-hidden />
              <input
                type="search"
                name="q"
                aria-label="Buscar por cliente, serviço, número ou referência"
                defaultValue={q}
                maxLength={100}
                placeholder="Cliente, serviço ou número"
              />
            </label>
            <select aria-label="Situação da nota" name="status" defaultValue={status}>
              <option value="">Todas as situações</option>
              <option value="pendencias">Com pendências</option>
              {Object.entries(labels).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
            <Button variant="outline">Filtrar</Button>
          </form>
        </div>
        <nav className={styles.filters} aria-label="Situação das notas de serviço">
          {filters.map(({ key, label }) => (
            <Link
              key={key}
              href={link(key)}
              aria-current={status === key ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
          {!filters.some(({ key }) => key === status) && (
            <span aria-current="page">{labels[status]}</span>
          )}
          {filtered && (
            <Link href="/notas-fiscais" className={styles.clear}>
              <X size={14} aria-hidden /> Limpar filtros
            </Link>
          )}
        </nav>
        {!rows.length ? (
          <EmptyState
            className={styles.empty}
            icon={FileText}
            title={filtered ? "Nenhuma nota encontrada" : "Nenhuma nota neste ambiente"}
            description={filtered
              ? "Altere os filtros ou volte à primeira página para encontrar outras notas."
              : provider
                ? "Crie uma nota a partir de uma cobrança ou informe o cliente e o serviço."
                : "Configure o emissor e os dados do serviço antes de criar a primeira nota."}
            action={!filtered && !provider && (
              <Link className={buttonVariants({ variant: "outline" })} href="/notas-fiscais?acao=configurar">
                <Settings2 size={16} aria-hidden /> Configurar emissor
              </Link>
            )}
          />
        ) : (
          <>
            <div className={styles.legend} aria-hidden>
              <span>Cliente e serviço</span><span>Documento</span>
              <span>Criação</span><span>Situação</span>
              <span className={styles.amount}>Valor</span>
            </div>
            {rows.map((r) => (
              <Link className={styles.invoice} key={r.id} href={link(status, page, r.id)}>
                <span className={styles.client}>
                  <span aria-hidden className={styles.initials}>
                    {r.name?.trim().split(/\s+/).slice(0, 2).map((word: string) => word[0]).join("").toUpperCase() || "·"}
                  </span>
                  <span className={styles.identity}>
                    <strong>{r.name}</strong>
                    <small>{r.title}</small>
                  </span>
                </span>
                <span className={styles.document}>
                  {r.number ? "NFS-e " + r.number : r.state === "review" ? "Rascunho" : "Sem número"}
                </span>
                <span className={styles.date}>{r.dated}</span>
                <Status state={r.state} />
                <strong className={styles.amount}>{money(r.amount)}</strong>
                <ChevronRight size={15} aria-hidden className={styles.next} />
              </Link>
            ))}
          </>
        )}
        {(page > 1 || pages > 1) && (
          <div className={styles.footer}>
            <PageControls
              page={page}
              pages={pages || undefined}
              previous={page > 1 && <Link href={link(status, page - 1)}><ChevronLeft aria-hidden /><span>Anterior</span></Link>}
              next={page < pages && <Link href={link(status, page + 1)}><span>Próxima</span><ChevronRight aria-hidden /></Link>}
            />
          </div>
        )}
      </section>
    </>
  );
}
