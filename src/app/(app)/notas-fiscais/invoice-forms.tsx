import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight, Check, ClipboardCheck, ContactRound, FileCheck2,
  FilePlus2, FileText, ReceiptText, Settings2,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { getSql } from "@/lib/db";
import { safeDocument, type Config } from "@/server/fiscal/provider";
import { receivedCharges } from "@/server/fiscal/service";
import { manage } from "./actions";
import { Environment, money, Status } from "./invoice-parts";
import styles from "./fiscal.module.css";

type FormScope = { org: string; local: boolean };

export async function NewInvoice({ org, config, local }: FormScope & { config: Config }) {
  const env = config.environment;
  const [contacts, charges] = await Promise.all([
    getSql()`select id,name from contact where organization_id=${org} and archived_at is null order by name limit 1000`,
    receivedCharges(org, env),
  ]);
  const hidden = (
    <>
      <input type="hidden" name="environment" value={env} />
      <input type="hidden" name="provider" value={config.provider} />
    </>
  );
  return (
    <>
      <div className={styles.heading}>
        <FilePlus2 size={20} aria-hidden />
        <div>
          <h2>Nova nota de serviço</h2>
          <p>{charges.length
            ? "Crie um rascunho avulso ou use uma cobrança já recebida."
            : "Informe o cliente e o serviço para criar um rascunho."}</p>
        </div>
      </div>
      <div className={styles.duo}>
        <div className={styles.stack}>
          <section className={styles.panel}>
            <h3 className={styles.section}><ContactRound size={18} aria-hidden /> Cliente e serviço</h3>
            <form action={manage} className={styles.body}>
              {hidden}
              <input type="hidden" name="action" value="manual" />
              <input type="hidden" name="request" value={randomUUID()} />
              <label>
                Cliente
                <select name="contact" required defaultValue="">
                  <option value="">Selecione o tomador</option>
                  {contacts.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
              <label>
                Descrição do serviço
                <textarea name="description" rows={3} required minLength={2} maxLength={1500} />
              </label>
              <label>
                Valor do serviço (R$)
                <input type="number" inputMode="decimal" name="amount" required min="0.01" max="20000000" step="0.01" placeholder="0,00" />
              </label>
              <small>{config.provider === "asaas"
                ? "O Asaas precisa de um pagador vinculado ao contato."
                : "Complete a ficha de faturamento do contato para emitir pelo Notaas."}</small>
              <div className={styles.actions}>
                <Button><Check size={16} aria-hidden /> Criar para revisão</Button>
              </div>
            </form>
          </section>
          {charges.length > 0 && (
            <section className={styles.panel}>
              <h3 className={styles.section}><ReceiptText size={18} aria-hidden /> Criar a partir de cobrança</h3>
              <form action={manage} className={styles.body}>
                {hidden}
                <input type="hidden" name="action" value="charge" />
                <label>
                  Cobrança recebida
                  <select name="charge" required defaultValue="">
                    <option value="">Selecionar cobrança</option>
                    {charges.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.contractId ? "Contrato" : "Avulsa"} · {a.name} · {a.description} · {money(a.amount)} · {a.due.split("-").reverse().join("/")} · {a.asaasId}
                      </option>
                    ))}
                  </select>
                </label>
                <div className={styles.actions}><Button variant="outline">Vincular cobrança</Button></div>
              </form>
            </section>
          )}
        </div>
        <section className={styles.panel}>
          <h3 className={styles.section}><ClipboardCheck size={18} aria-hidden /> Resumo</h3>
          <div className={styles.body}>
            <dl className={styles.data}>
              <div><dt>Documento</dt><dd>NFS-e</dd></div>
              <div><dt>Emissor</dt><dd>{config.provider === "asaas" ? "Asaas" : "Notaas"}</dd></div>
              <div><dt>Ambiente</dt><dd><Environment env={env} /></dd></div>
              <div><dt>Serviço padrão</dt><dd>{config.service}</dd></div>
            </dl>
            <p className={styles.success}>{local
              ? "Ambiente de demonstração. O envio ao emissor está bloqueado."
              : "A nota ficará em revisão até a confirmação da emissão."}</p>
          </div>
        </section>
      </div>
    </>
  );
}

export async function InvoiceDetails({ org, env, id, local }: FormScope & {
  env: Config["environment"];
  id: string;
}) {
  const [r] = await getSql()`
    select f.*,c.name,to_char(f.created_at at time zone 'America/Sao_Paulo','DD/MM/YYYY') as dated
    from fiscal_invoice f
    join contact c on c.organization_id=f.organization_id and c.id=f.contact_id
    where f.organization_id=${org} and f.environment=${env} and f.id=${id}::uuid`;
  if (!r) notFound();
  return (
    <>
      <div className={styles.heading}>
        <FileCheck2 size={20} aria-hidden />
        <div>
          <h2>{r.number ? "NFS-e " + r.number : r.state === "review" ? "Revisão da nota" : "Nota de serviço"}</h2>
          <p>{r.name}</p>
        </div>
        <Status state={r.state} />
      </div>
      <div className={styles.duo}>
        <section className={styles.panel}>
          <h3 className={styles.section}><FileText size={18} aria-hidden /> Dados do serviço</h3>
          <div className={styles.body}>
            <dl className={styles.data}>
              <div><dt>Tomador</dt><dd>{r.name}</dd></div>
              <div><dt>Descrição</dt><dd>{r.title}</dd></div>
              <div><dt>Criação</dt><dd>{r.dated}</dd></div>
              <div><dt>Valor do serviço</dt><dd>{money(r.amount)}</dd></div>
            </dl>
            <details className={styles.technical}>
              <summary>Dados técnicos</summary>
              <dl className={styles.data}>
                <div><dt>Serviço</dt><dd>{r.config.code} · {r.config.service}</dd></div>
                <div><dt>Referência</dt><dd>{r.id}</dd></div>
                <div><dt>Origem</dt><dd>{r.payment_ref}</dd></div>
                {r.contract_id && <div><dt>Contrato</dt><dd>{r.contract_id}</dd></div>}
                {r.remote_id && <div><dt>Emissor</dt><dd>{r.remote_id}</dd></div>}
              </dl>
            </details>
            {r.remote_id && (
              <div className={styles.actions}>
                {(["pdf", "xml"] as const).map((format) => {
                  const url = safeDocument(r[format]);
                  return (url || r.provider === "notaas") && (
                    <a
                      key={format}
                      className={buttonVariants({ variant: "outline" })}
                      href={url ?? "/notas-fiscais/documento?id=" + r.id + "&format=" + format}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Abrir {format.toUpperCase()}
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        </section>
        <section className={styles.panel}>
          <h3 className={styles.section}><Settings2 size={18} aria-hidden /> Emissão</h3>
          <div className={styles.body}>
            <dl className={styles.data}>
              <div><dt>Emissor</dt><dd>{r.provider === "asaas" ? "Asaas" : "Notaas"}</dd></div>
              <div><dt>Ambiente</dt><dd><Environment env={env} /></dd></div>
            </dl>
            {r.reason && <p className={styles.warning}>{r.reason}</p>}
            <form action={manage} className={styles.stack}>
              <input type="hidden" name="id" value={r.id} />
              {r.state === "review" && (
                <>
                  <div className={styles.row}>
                    <Button formNoValidate variant="outline" name="action" value="verify">Conferir dados locais</Button>
                    <Button formNoValidate variant="outline" name="action" value="refresh">Aplicar configuração atual</Button>
                  </div>
                  {!local && (
                    <>
                      <label>
                        <input name="confirm" type="checkbox" required />
                        Confirmo a emissão em {env === "sandbox" ? "homologação" : "produção"}.
                      </label>
                      <div className={styles.actions}>
                        <Button name="action" value="issue">
                          {env === "sandbox" && r.provider === "notaas" ? "Validar no Notaas" : "Solicitar emissão"}
                        </Button>
                      </div>
                    </>
                  )}
                </>
              )}
              {r.remote_id && (
                <div className={styles.row}>
                  <Button name="action" value="status" formNoValidate variant="outline">Consultar situação</Button>
                </div>
              )}
            </form>
            {!local && r.state === "issued" && (
              <details className={styles.technical}>
                <summary>Cancelar nota fiscal</summary>
                <form action={manage} className={styles.stack}>
                  <input type="hidden" name="id" value={r.id} />
                  <label>
                    Justificativa de cancelamento
                    <input minLength={15} maxLength={255} required name="reason" />
                  </label>
                  <label>
                    <input type="checkbox" name="confirm" required />
                    Confirmo a solicitação de cancelamento
                  </label>
                  <div className={styles.actions}>
                    <Button variant="destructive" name="action" value="cancel">Solicitar cancelamento</Button>
                  </div>
                </form>
              </details>
            )}
            <Link className={styles.configure} href="/notas-fiscais?acao=configurar">
              Configuração fiscal <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}
