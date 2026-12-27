import { issuerLines } from "@/lib/proposal-issuer";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download, FileText } from "lucide-react";
import { LinkOpened } from "./link-opened";
import { Accept } from "@/components/proposals/accept";
import { getPublicDocument } from "@/server/proposals/service";
import { todayInBrazil } from "@/server/asaas/types";
import { fields, brl, localDate, paymentMethods } from "@/lib/proposals";
import layout from "./document.module.css";
import s from "@/components/proposals/proposals.module.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Proposta comercial",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function PublicProposal({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params,
    doc = await getPublicDocument(token);
  if (!doc) notFound();
  const expired = doc.validUntil < todayInBrazil();
  return (
    <main className={s.publicShell}>
      {!expired && doc.status==="published" && <LinkOpened token={token}/>}
      <article className={`${s.sheet} ${layout.document}`}>
        <header className={`${s.documentHead} crm-brand-band`}>
          <div className={`${s.docBrand} ${layout.brand}`}>
            <FileText className="crm-band-icon" size={19} aria-hidden />
            {doc.issuer}
          </div>
          <span className="crm-band-muted">Proposta comercial · {doc.id.slice(0, 8).toUpperCase()}</span>
          <h1>{doc.title}</h1>
          <p>
            Preparada para <strong>{doc.customer.name}</strong>
          </p>
        </header>
        <div className={s.documentBody}>
          <div className={`${s.documentMeta} ${layout.meta}`}>
            <div>
              <small>Validade da proposta</small>
              <strong>{localDate(doc.validUntil)}</strong>
            </div>
            <div>
              <small>Forma de pagamento</small>
              <strong>{paymentMethods[doc.billingType]}</strong>
            </div>
            <div>
              <small>Vencimento da cobrança</small>
              <strong>{localDate(doc.dueDate)}</strong>
            </div>
          </div>
          <div className={layout.parties}>
          {doc.issuerProfile && <section className={s.issuerBlock}>
            <h2>Empresa emitente</h2>
            <strong>{doc.issuer}</strong>
            {issuerLines(doc.issuerProfile).map((line,i) => <p key={i}>{line}</p>)}
          </section>}
          {Object.entries(fields).some(
            ([k]) => doc.customer[k as keyof typeof fields],
          ) && (
            <section>
              <h2>Dados do cliente</h2>
              <strong>{doc.customer.name}</strong>
              <dl className={layout.clientFacts}>
                {Object.entries(fields).map(([k, label]) => {
                  const value = doc.customer[k as keyof typeof fields];
                  return value ? (
                    <div key={k}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ) : null;
                })}
              </dl>
            </section>
          )}
          </div>
          {doc.description && (
            <section>
              <h2>Escopo da proposta</h2>
              <p>{doc.description}</p>
            </section>
          )}
          <section>
            <h2>Produtos e serviços</h2>
            <table className={layout.items}>
              <thead><tr>
                <th scope="col">Produto ou serviço</th>
                <th scope="col">Qtd.</th>
                <th scope="col">Unitário</th>
                <th scope="col">Subtotal</th>
              </tr></thead>
              <tbody>{doc.items.map((item, i) => (
                <tr key={i}>
                  <td><strong>{item.name}</strong>
                    {item.description && <p>{item.description}</p>}
                    <small className={layout.mobilePrice}>{item.quantity} × {brl(item.unitCents)}</small>
                  </td>
                  <td>{item.quantity}</td>
                  <td>{brl(item.unitCents)}</td>
                  <td><strong>{brl(item.quantity * item.unitCents)}</strong></td>
                </tr>
              ))}</tbody>
            </table>
            <div className={s.total}>
              <span>Total da proposta</span>
              <strong>{brl(doc.totalCents)}</strong>
            </div>
          </section>
          {doc.deliveryTerms && (
            <section>
              <h2>Prazos de entrega</h2>
              <p>{doc.deliveryTerms}</p>
            </section>
          )}
          {doc.terms && (
            <section>
              <h2>Condições e observações</h2>
              <p>{doc.terms}</p>
            </section>
          )}
          <footer className={s.documentFoot}>
            {doc.status === "accepted" ? (
              <strong>Proposta aceita</strong>
            ) : expired ? (
              <strong>
                Validade encerrada. Solicite uma nova proposta à equipe.
              </strong>
            ) : (
              <Accept token={token} total={doc.totalCents} />
            )}
            <a className={s.secondary} href={`/p/${token}/pdf`}>
              <Download size={16} /> Abrir PDF
            </a>
          </footer>
        </div>
      </article>
    </main>
  );
}
