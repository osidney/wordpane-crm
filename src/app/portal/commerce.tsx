import { Signature } from "./signature";
import s from "./signature.module.css";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  Download,
  FileCheck2,
  Package,
  ShoppingBag,
  Star,
} from "lucide-react";
import type { portalCommerce } from "@/server/commerce/service";
import type { listBills } from "@/server/commerce/billing";
import {
  cycleLabels,
  stateLabels,
  minimumTotal,
  amount as price,
  localDay as date,
  trialEnd,
} from "@/lib/commerce";
import { todayInBrazil } from "@/server/asaas/types";
import { portalInvoices } from "@/server/fiscal/service";
import { PortalForm } from "@/components/customer-portal/forms";
import { checkout } from "./actions";

type Sales = Awaited<ReturnType<typeof portalCommerce>>;
type RecordItem = Sales["contracts"][number];
type Plan = Sales["plans"][number];
type Props = {
  sales: Sales;
  bills: Awaited<ReturnType<typeof listBills>>;
  tab: "catalogo" | "contratos" | "servicos";
  selected?: string;
  canManage: boolean;
  fiscal: boolean;
};
// O período termina à meia-noite da data armazenada (limite exclusivo).
const lastDay = (iso: string) =>
  date(new Date(Date.parse(iso) - 86400000).toISOString());
const months = (n: number) => (n === 1 ? "1 mês" : n + " meses");
const go = (id: string, tab = "contratos") =>
  "/portal?guia=" + tab + "&contrato=" + encodeURIComponent(id);

function Product({ data: d }: Pick<Plan, "data">) {
  return (
    <div className="portal-product">
      <span className="portal-highlight-icon">
        {d.icon && /\p{Extended_Pictographic}/u.test(d.icon) ? (
          d.icon
        ) : (
          <Package size={20} />
        )}
      </span>
      <div>
        <small>{d.category || "Serviço"}</small>
        <h3>{d.name}</h3>
      </div>
    </div>
  );
}

function Price({ data: d }: Pick<Plan, "data">) {
  return (
    <div className="portal-plan-price">
      <b>{price(d.price)}</b> <span>{cycleLabels[d.cycle]}</span>
      {d.discount > 0 && (
        <small>Preço final com {d.discount}% de desconto incluído</small>
      )}
      {d.trialDays > 0 && (
        <small>
          Teste de {d.trialDays} {d.trialDays === 1 ? "dia" : "dias"} antes da
          primeira cobrança do serviço
          {d.setup > 0 ? ", sem incluir a implantação" : ""}.
        </small>
      )}
      {d.setup > 0 && <small>Implantação de {price(d.setup)}</small>}
    </div>
  );
}

function Offer({ plan, existing }: { plan: Plan; existing?: RecordItem }) {
  const d = plan.data;
  const action =
    d.mode === "quote"
      ? "Solicitar orçamento"
      : d.mode === "approval"
        ? "Solicitar aprovação"
        : "Revisar contrato";
  return (
    <article
      className="portal-section portal-plan"
      data-featured={d.featured || undefined}
    >
      {d.featured && (
        <span className="portal-badge">
          <Star size={14} aria-hidden /> Destaque
        </span>
      )}
      <Product data={d} />
      <p>{d.description}</p>
      {d.benefits && (
        <ul>
          {d.benefits
            .split("\n")
            .filter(Boolean)
            .map((line, i) => (
              <li key={i}>
                <Check size={16} />
                {line}
              </li>
            ))}
        </ul>
      )}
      <div className="portal-plan-terms">
        {d.mode === "quote" ? (
          <strong>Valor sob consulta</strong>
        ) : (
          <Price data={d} />
        )}
        <p>
          Vigência de {months(d.term)} ·{" "}
          {d.minimum
            ? "Permanência mínima de " + months(d.minimum)
            : "Sem permanência mínima"}
        </p>
        {existing ? (
          <Link className="portal-inline" href={go(existing.id)}>
            {existing.state === "pending"
              ? "Revisar e assinar"
              : "Acompanhar solicitação"}{" "}
            <ArrowRight size={16} />
          </Link>
        ) : (
          <PortalForm action={checkout.bind(null, plan.id)} label={action}>
            <input type="hidden" name="operation" value="order" />
          </PortalForm>
        )}
      </div>
    </article>
  );
}

function Dates({ item: c }: { item: RecordItem }) {
  const d = c.snapshot;
  const start = Date.parse(c.starts_on),
    end = Date.parse(c.ends_on);
  const progress = Math.max(
    0,
    Math.min(
      100,
      Math.floor(((Date.parse(todayInBrazil()) - start) * 100) / (end - start)),
    ),
  );
  return (
    <div className="portal-dates">
      <div>
        <CalendarDays size={15} aria-hidden /> {date(c.starts_on)} a{" "}
        {lastDay(c.ends_on)}
      </div>
      {c.state === "active" && end > start && (
        <div>
          <progress
            value={progress}
            max={100}
            aria-label="Vigência transcorrida"
          />
          {progress}%
        </div>
      )}
      <small>
        {d.minimum
          ? "Permanência mínima até " + lastDay(c.minimum_until)
          : "Sem permanência mínima"}
      </small>
    </div>
  );
}

function State({ item }: { item: RecordItem }) {
  return (
    <span className="portal-badge" data-state={item.state}>
      {item.parent_id && (item.is_renewal ? "Renovação · " : "Aditivo · ")}
      {stateLabels[item.state]}
    </span>
  );
}

export function ServicesPreview({
  sales,
  canManage,
}: Pick<Props, "sales" | "canManage">) {
  const live = sales.contracts.filter((c) =>
    ["active", "accepted", "pending", "requested"].includes(c.state),
  );
  return (
    <section className="portal-section">
      <h2>Meus serviços</h2>
      {live.length ? (
        live.slice(0, 3).map((c) => (
          <Link
            key={c.id}
            href={go(c.id, c.state === "active" ? "servicos" : "contratos")}
            className="portal-summary-row"
          >
            <Package />
            <span>{c.snapshot.name}</span>
            <State item={c} />
            <ArrowRight />
          </Link>
        ))
      ) : (
        <p className="portal-empty">Nenhum serviço ativo no momento.</p>
      )}
      <div className="portal-actions">
        <Link className="portal-inline" href="/portal?guia=servicos">
          Ver serviços <ArrowRight size={15} />
        </Link>
        {canManage && (
          <Link className="portal-button" href="/portal?guia=catalogo">
            <ShoppingBag size={16} />
            Contratar serviços
          </Link>
        )}
      </div>
    </section>
  );
}

export function Commerce({
  tab,
  sales,
  canManage,
  selected,
  fiscal,
  bills,
}: Props) {
  if (tab === "catalogo")
    return !sales.plans.length ? (
      <p className="portal-section portal-empty">
        Nenhum plano disponível para contratação.
      </p>
    ) : (
      <div className="portal-stack">
        <p className="portal-guide">
          Escolha seu plano para revisar as condições antes de confirmar.
          Solicitar um orçamento ou uma aprovação não gera cobrança.
        </p>
        <div className="portal-plans">
          {sales.plans.map((plan) => (
            <Offer
              key={plan.id}
              plan={plan}
              existing={sales.contracts.find(
                (c) =>
                  c.plan_id === plan.id &&
                  !c.parent_id &&
                  !c.external_id &&
                  ["pending", "requested"].includes(c.state),
              )}
            />
          ))}
        </div>
      </div>
    );
  const services = tab === "servicos";
  if (!selected)
    return sales.contracts.length ? (
      <div className="portal-plans">
        {sales.contracts.map((c) => (
          <article key={c.id} className="portal-plan portal-section">
            <State item={c} />
            <Product data={c.snapshot} />
            {!!c.body_hash && (
              <>
                <Price data={c.snapshot} />
                <Dates item={c} />
              </>
            )}
            <div className="portal-actions">
              <Link className="portal-inline" href={go(c.id, tab)}>
                {services
                  ? "Ver serviço"
                  : c.state === "pending"
                    ? canManage
                      ? "Revisar e assinar"
                      : "Revisar contrato"
                    : "Ver detalhes"}{" "}
                <ArrowRight size={15} />
              </Link>
              {services && !!c.body_hash && (
                <Link className="portal-inline" href={go(c.id)}>
                  <FileCheck2 size={15} />
                  {canManage && c.state === "pending"
                    ? "Revisar e assinar"
                    : "Ver contrato"}
                </Link>
              )}
            </div>
          </article>
        ))}
      </div>
    ) : (
      <p className="portal-section portal-empty">
        {services
          ? "Nenhum serviço cadastrado."
          : "Nenhum contrato registrado."}
      </p>
    );
  const c = sales.contracts.find((row) => row.id === selected);
  if (!c) notFound();
  const amendments = sales.contracts.filter((row) => row.parent_id === c.id);
  const d = c.snapshot,
    related = bills.filter((b) => b.contractId === c.id);
  return (
    <div className="portal-stack">
      <Link className="portal-inline" href={"/portal?guia=" + tab}>
        <ArrowLeft size={16} />
        {services ? "Meus serviços" : "Meus contratos"}
      </Link>
      <article className="portal-section portal-contract">
        <div className="portal-actions">
          <Product data={d} />
          <State item={c} />
        </div>
        {!c.body_hash ? (
          c.state === "cancelled" ? (
            <p>Solicitação cancelada antes da geração do contrato.</p>
          ) : (
            <p>
              Solicitação recebida. Aguarde a análise da equipe antes de revisar
              o contrato.
            </p>
          )
        ) : (
          <>
            {services && c.state === "active" && d.welcome && (
              <p className="portal-guide">
                Boas-vindas! Seu serviço está ativo. Aqui você pode consultar as
                condições, acompanhar a vigência e acessar o contrato.
              </p>
            )}
            {services && c.state === "active" && c.hasCourses && (
              <Link className="portal-inline" href="/portal?guia=cursos">
                Acessar treinamentos <ArrowRight size={16} />
              </Link>
            )}
            {services && d.description && <p>{d.description}</p>}
            <div className={s.summary}>
              <Price data={d} />
              <Dates item={c} />
            </div>
            <details className={s.extra} open={services}>
              <summary>Condições do serviço e renovação</summary>
              <dl>
                <div>
                  <dt>Vigência</dt>
                  <dd>{months(d.term)}</dd>
                </div>
                <div>
                  <dt>Renovação</dt>
                  <dd>
                    {d.autoRenew
                      ? "Proposta automática, sujeita a novo aceite"
                      : "Manual"}
                  </dd>
                </div>
                <div>
                  <dt>Permanência mínima</dt>
                  <dd>{d.minimum ? months(d.minimum) : "Sem fidelidade"}</dd>
                </div>
                {d.trialDays > 0 && (
                  <div>
                    <dt>Último dia de teste</dt>
                    <dd>{lastDay(trialEnd(c.starts_on, d.trialDays))}</dd>
                  </div>
                )}
                {!!d.minimum && (
                  <div>
                    <dt>
                      {d.setup
                        ? "Total mínimo com implantação"
                        : "Total do período mínimo"}
                    </dt>
                    <dd>{price(minimumTotal(d, c.starts_on))}</dd>
                  </div>
                )}
              </dl>
              {c.parent_id && (
                <Link href={go(c.parent_id)} className="portal-inline">
                  <FileCheck2 size={16} /> Ver contrato de origem
                </Link>
              )}
              {amendments.map((row) => (
                <Link key={row.id} href={go(row.id)} className="portal-inline">
                  <FileCheck2 size={16} />
                  {row.is_renewal ? "Renovação" : "Aditivo"} de{" "}
                  {date(row.starts_on)} · {stateLabels[row.state]}
                  <ArrowRight size={15} />
                </Link>
              ))}
              {d.cancellation && (
                <p>
                  <strong>Cancelamento</strong> · {d.cancellation}
                </p>
              )}
              {d.adjustment && (
                <p>
                  <strong>Reajuste</strong> · {d.adjustment}
                </p>
              )}
            </details>
            {services && c.accepted_at && (
              <p className="portal-inline">
                <FileCheck2 size={16} />
                Aceite registrado em{" "}
                {new Date(c.accepted_at).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })}{" "}
                (Brasília)
              </p>
            )}
            <div className="portal-actions">
              {services && (
                <Link href={go(c.id)} className="portal-button">
                  {canManage && c.state === "pending"
                    ? "Revisar e assinar"
                    : "Ver contrato"}
                </Link>
              )}
              {services && (
                <a
                  className="portal-inline"
                  href={"/portal/contrato/" + encodeURIComponent(c.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Download size={16} />
                  Contrato em PDF
                </a>
              )}
              {fiscal && (
                <Link className="portal-inline" href={go(c.id, "notas")}>
                  Notas fiscais
                </Link>
              )}
            </div>
          </>
        )}
      </article>
      {!services && !!c.body_hash && (
        <div className={s.layout}>
          <div className={s.grid}>
            <section className={s.paper}>
              <header>
                <h2>Contrato de prestação de serviços</h2>
                <a
                  className={s.link}
                  href={"/portal/contrato/" + encodeURIComponent(c.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Download size={16} />
                  Contrato em PDF
                </a>
              </header>
              <div
                role="region"
                aria-label="Texto do contrato"
                className={s.document}
              >
                {c.body.split("\n\n").map((part, i) => {
                  const prefix = part.match(
                    /^(Contratada|Contratante|Serviço|Preço|Vigência|Permanência mínima|Renovação|Cancelamento|Reajuste):/u,
                  )?.[0];
                  return (
                    <p key={i}>
                      {prefix ? (
                        <>
                          <strong>{prefix}</strong>
                          {part.slice(prefix.length)}
                        </>
                      ) : (
                        part
                      )}
                    </p>
                  );
                })}
              </div>
              <footer className={s.checksum}>
                Identificação desta versão · SHA-256<code>{c.body_hash}</code>
              </footer>
            </section>
            <aside className={s.sign} aria-label="Assinatura do contrato">
              {c.accepted_at ? (
                <>
                  <h2>
                    <FileCheck2 aria-hidden size={20} />
                    {c.signerName ? "Contrato assinado" : "Aceite confirmado"}
                  </h2>
                  {c.signerName && (
                    <div className={s.preview}>
                      <span>{c.signerName}</span>
                      <small>Assinatura eletrônica</small>
                    </div>
                  )}
                  <p className={s.note}>
                    Aceite registrado em{" "}
                    {new Date(c.accepted_at).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                    })}{" "}
                    (Brasília).
                  </p>
                  <a
                    className={s.link}
                    href={"/portal/contrato/" + encodeURIComponent(c.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Download size={16} />
                    PDF com comprovante
                  </a>
                </>
              ) : c.state === "pending" && c.ends_on > todayInBrazil() ? (
                canManage ? (
                  <Signature
                    id={c.id}
                    hash={c.body_hash}
                    period={
                      d.minimum
                        ? "da permanência mínima de " + months(d.minimum)
                        : "da vigência de " + months(d.term)
                    }
                  />
                ) : (
                  <p>Somente o gestor da conta pode assinar este contrato.</p>
                )
              ) : (
                <p>Este documento está disponível apenas para consulta.</p>
              )}
            </aside>
          </div>
        </div>
      )}
      {!!related.length && (
        <section className="portal-section">
          <h2>Faturas do serviço</h2>
          {related.map((b) => (
            <div className="portal-data-row" key={b.id}>
              <div>
                <strong>{b.title}</strong>
                <small>Vencimento {date(b.date)}</small>
              </div>
              <b>{price(b.amount)}</b>
              <span
                className="portal-badge"
                data-overdue={b.providerStatus === "OVERDUE" || undefined}
              >
                {b.status}
              </span>
              {b.url && (
                <a
                  href={b.url}
                  rel="noreferrer"
                  target="_blank"
                  className="portal-inline"
                >
                  Abrir fatura <ArrowUpRight size={15} />
                </a>
              )}
            </div>
          ))}
        </section>
      )}
      {services && canManage && ["active", "accepted"].includes(c.state) && (
        <section className="portal-section">
          <h2>Alterar serviço</h2>
          <p className="portal-guide">
            A equipe vai analisar o pedido. O envio não altera nem encerra o
            contrato automaticamente.
          </p>
          <PortalForm
            action={checkout.bind(null, c.id)}
            label="Enviar solicitação"
          >
            <input type="hidden" name="operation" value="change" />
            <label>
              Tipo de solicitação
              <select name="kind" required defaultValue="">
                <option disabled value="">
                  Selecione
                </option>
                <option value="upgrade">Trocar de plano</option>
                <option value="cancel">Cancelar serviço</option>
              </select>
            </label>
            <label>
              Detalhes do pedido
              <textarea name="reason" maxLength={2000} rows={3} />
            </label>
          </PortalForm>
        </section>
      )}
    </div>
  );
}

export async function Fiscal({
  org,
  contactId,
  selected,
}: {
  org: string;
  contactId: string;
  selected?: string;
}) {
  const invoices = (await portalInvoices(org, contactId)).filter(
    (row) => !selected || row.contractId === selected,
  );
  return (
    <section className="portal-section">
      <h2>{selected ? "Notas do serviço" : "Notas fiscais de serviço"}</h2>
      {selected && (
        <Link className="portal-inline" href="/portal?guia=notas">
          Todas as notas <ArrowRight size={14} />
        </Link>
      )}
      {invoices.length ? (
        invoices.map((row) => (
          <div className="portal-data-row" key={row.id}>
            <div>
              <strong>
                {row.number && "Nº " + row.number + " · "}
                {row.title}
              </strong>
              <small>{date(row.date)}</small>
            </div>
            <b>{price(row.amount)}</b>
            <span className="portal-badge">{row.status}</span>
            <div className="portal-actions">
              {row.pdf && (
                <a
                  href={row.pdf}
                  target="_blank"
                  rel="noreferrer"
                  className="portal-inline"
                >
                  <Download size={14} />
                  {row.pdfLabel ?? "PDF"}
                </a>
              )}
              {row.xml && (
                <a
                  href={row.xml}
                  target="_blank"
                  rel="noreferrer"
                  className="portal-inline"
                >
                  <Download size={14} />
                  XML
                </a>
              )}
            </div>
          </div>
        ))
      ) : (
        <p className="portal-empty">Nenhuma nota fiscal disponível.</p>
      )}
    </section>
  );
}
