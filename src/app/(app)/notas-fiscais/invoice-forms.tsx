import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight, Check, ClipboardCheck, ContactRound, FileCheck2,
  ExternalLink, FilePlus2, FileText, History, ReceiptText, Settings2,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { getSql } from "@/lib/db";
import { todayInBrazil } from "@/server/asaas/types";
import { safeDocument, type Config } from "@/server/fiscal/provider";
import { labels, receivedCharges } from "@/server/fiscal/service";
import { manage } from "./actions";
import { Environment, money, providerName, Status } from "./invoice-parts";
import { InvoiceShare } from "./invoice-share";
import styles from "./fiscal.module.css";

type FormScope = { org: string; local: boolean };

type AuditItem = { id: string; action: string; state: string | null; dated: string };
const actionLabels: Record<string, string> = {
  manual: "Nota avulsa", charge: "Nota de cobrança", draft: "Rascunho",
  verify: "Conferência local", issue: "Emissão", refresh: "Revisão",
  status: "Consulta", cancel: "Cancelamento", replace: "Substituição", discard: "Descarte",
};

function InvoiceTimeline({ items }: { items: AuditItem[] }) {
  return (
    <details className={styles.technical}>
      <summary>Histórico da nota</summary>
      <ol className={styles.timeline}>
        {items.map((item) => (
          <li key={item.id}>
            <History size={15} aria-hidden />
            <span>{actionLabels[item.action] ?? "Atualização"}{item.state && labels[item.state] && " · " + labels[item.state]}</span>
            <small>{item.dated}</small>
          </li>
        ))}
      </ol>
    </details>
  );
}

export async function NewInvoice({ org, config, local, inter }: FormScope & { config: Config; inter?: string }) {
  const env = config.environment;
  const today = todayInBrazil();
  const national = config.provider === "nacional";
  const competence = national && (
    <label>
      Data de competência
      <input type="date" name="competence" required max={today} defaultValue={today} />
      <small>Informe a data de prestação do serviço.</small>
    </label>
  );
  const [contacts, received] = await Promise.all([
    inter ? [] : getSql()`select id,name from contact where organization_id=${org} and archived_at is null order by name limit 1000`,
    inter ? receivedCharges(org, env, "inter:" + inter) : receivedCharges(org, env),
  ]);
  const charges = received.filter((charge) => {
    if (national) return (!charge.provider || charge.provider === config.provider) && (!charge.serviceCode || charge.serviceCode === config.code);
    return charge.provider !== "nacional";
  });
  const hidden = (
    <>
      <input type="hidden" name="environment" value={env} />
      <input type="hidden" name="provider" value={config.provider} />
    </>
  );
  const selected = inter ? charges.find((a) => a.id === "inter:" + inter) : undefined;
  if (inter && (!national || !selected)) {
    return (
      <section className={styles.panel}>
        <h2 className={styles.section}><ReceiptText size={18} aria-hidden /> Cobrança do Banco Inter</h2>
        <div className={styles.body}>
          <p role="status">{national
            ? "Cobrança indisponível para esta nota. Confira a baixa, o contato e se os ambientes da cobrança e do emissor coincidem."
            : "A cobrança do Inter requer o Emissor Nacional. O proprietário pode revisar a configuração fiscal."}</p>
          <div className={styles.row}>
            <Environment env={env} provider={config.provider} />
            <Link className={styles.configure} href={"/notas-fiscais?acao=configurar&inter=" + inter}>
              Configurar emissor <ArrowRight size={15} aria-hidden />
            </Link>
            <Link className={styles.configure} href="/banco-inter">Ver cobranças <ArrowRight size={15} aria-hidden /></Link>
          </div>
        </div>
      </section>
    );
  }
  return (
    <>
      <div className={styles.heading}>
        <FilePlus2 size={20} aria-hidden />
        <div>
          <h2>Nova nota de serviço</h2>
          <p>{selected
            ? "Confira o pagamento do Banco Inter e informe a data da prestação do serviço."
            : charges.length
            ? "Crie um rascunho avulso ou use uma cobrança já recebida."
            : "Informe o cliente e o serviço para criar um rascunho."}</p>
        </div>
      </div>
      <div className={styles.duo}>
        {selected ? (
          <section className={styles.panel}>
            <h3 className={styles.section}><ReceiptText size={18} aria-hidden /> Banco Inter · Cobrança paga</h3>
            <form action={manage} className={styles.body}>
              {hidden}
              <input type="hidden" name="action" value="charge" />
              <input type="hidden" name="charge" value={selected.id} />
              <dl className={styles.data}>
                <div><dt>Referência</dt><dd>{selected.interReference}</dd></div>
                <div><dt>Tomador</dt><dd>{selected.name}</dd></div>
                <div><dt>Descrição</dt><dd>{selected.description}</dd></div>
                <div><dt>Valor</dt><dd>{money(selected.amount)}</dd></div>
              </dl>
              {competence}
              <small>O CPF ou CNPJ da ficha de faturamento deve coincidir com o do pagador.</small>
              <div className={styles.actions}>
                <Button><Check size={16} aria-hidden /> Criar para revisão</Button>
              </div>
            </form>
          </section>
        ) : <div className={styles.stack}>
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
                <textarea name="description" rows={3} required minLength={2} maxLength={national ? 1000 : 1500} />
              </label>
              <div className={styles.columns}>
                <label>
                  Valor do serviço (R$)
                  <input type="number" inputMode="decimal" name="amount" required min="0.01" max="20000000" step="0.01" placeholder="0,00" />
                </label>
                {competence}
              </div>
              <small>{config.provider === "asaas"
                ? "O Asaas precisa de um pagador vinculado ao contato."
                : national ? "Confira o nome, CPF ou CNPJ e endereço na ficha de faturamento do cliente antes de emitir."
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
                        {a.interReference ? "Banco Inter" : a.contractId ? "Contrato" : "Avulsa"} · {a.name} · {a.description} · {money(a.amount)} · {a.due.split("-").reverse().join("/")} · {a.interReference ?? a.asaasId}
                      </option>
                    ))}
                  </select>
                </label>
                {competence}
                <div className={styles.actions}><Button variant="outline">Vincular cobrança</Button></div>
              </form>
            </section>
          )}
        </div>}
        <section className={styles.panel}>
          <h3 className={styles.section}><ClipboardCheck size={18} aria-hidden /> Resumo</h3>
          <div className={styles.body}>
            <dl className={styles.data}>
              <div><dt>Documento</dt><dd>NFS-e</dd></div>
              <div><dt>Emissor</dt><dd>{providerName[config.provider]}</dd></div>
              <div><dt>Ambiente</dt><dd><Environment env={env} /></dd></div>
              <div><dt>Serviço padrão</dt><dd>{config.service}</dd></div>
              {national && <div><dt>Código nacional</dt><dd>{config.code}</dd></div>}
            </dl>
            <p className={styles.success}>{local
              ? "Ambiente de demonstração. O envio ao emissor está bloqueado."
              : national && env === "sandbox" ? "A nota será criada para revisão. Confirme a emissão em homologação para testar o certificado, sem valor fiscal."
              : "A nota ficará em revisão até a confirmação da emissão."}</p>
            {received.length > charges.length && (
              <small>Algumas cobranças exigem outro emissor ou código de serviço. Confira a configuração fiscal.</small>
            )}
          </div>
        </section>
      </div>
    </>
  );
}

export async function InvoiceDetails({ org, env, id, local, blocked = false, archived = false, contacts, inbox, active }: FormScope & {
  env: Config["environment"];
  id: string;
  blocked?: boolean;
  archived?: boolean;
  active?: Config;
  contacts?: boolean;
  inbox?: boolean;
}) {
  const [r] = await getSql()`
    select f.id,f.title,f.number,f.amount,f.config,f.state,f.reason,f.provider,f.remote_id,f.contact_id,
      f.contract_id,f.payment_ref,f.pdf,f.xml,f.dps_id,f.replaces_id,f.replacement_reason,
      exists(select 1 from settings_module m where m.organization_id=f.organization_id and m.module='inter') as inter_enabled,
      sub.id as replacement_id,sub.state as replacement_state,
      (select json_agg(entry) from (
        select a.id::text, a.action, a.state,
          to_char(a.created_at at time zone 'UTC' at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') as dated
        from fiscal_audit a
        where a.organization_id=f.organization_id and a.invoice_id=f.id and a.environment=f.environment
        order by a.id desc limit 30
      ) entry) as timeline,
      to_char(f.competence,'DD/MM/YYYY') as competence,
      c.name, c.channel='whatsapp' and c.archived_at is null and c.wa_identity not like '%@g.us' as whatsapp,
      to_char(f.created_at at time zone 'America/Sao_Paulo','DD/MM/YYYY') as dated
    from fiscal_invoice f
    join contact c on c.organization_id=f.organization_id and c.id=f.contact_id
    left join fiscal_invoice sub on sub.organization_id=f.organization_id and sub.environment=f.environment
      and sub.replaces_id=f.id and sub.state not in ('cancelled','discarded')
    where f.organization_id=${org} and f.environment=${env} and f.id=${id}::uuid`;
  if (!r) notFound();
  const national = r.provider === "nacional";
  const inactive = active && (active.provider !== r.provider || (national && active.national?.cnpj !== r.config.national?.cnpj));
  const canSend = !local && !archived && !inactive && !(national && blocked);
  const link = (noteId: string) => "/notas-fiscais?nota=" + noteId + (archived ? "&environment=" + env : "");
  const canCheck = national ? !!r.dps_id && ["issued", "cancelling", "unknown"].includes(r.state) : !!r.remote_id;
  const canCorrect = national && r.state === "error" && !r.remote_id;
  const original = r.replaces_id;
  const consultation = national && !local && env === "production" && r.state === "issued" && /^\d{50}$/.test(r.remote_id)
    ? "https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=" + r.remote_id
    : null;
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
              <div><dt>Tomador</dt><dd>
                {contacts && r.contact_id ? (
                  <Link className={styles.inlineLink} href={"/contacts?contato=" + encodeURIComponent(r.contact_id)}>{r.name}</Link>
                ) : r.name}
              </dd></div>
              <div><dt>Descrição</dt><dd>{r.title}</dd></div>
              {r.payment_ref.startsWith("inter:") && (
                <div><dt>Cobrança</dt><dd>
                  {r.inter_enabled ? (
                    <Link className={styles.inlineLink} href={"/banco-inter?cobranca=" + encodeURIComponent(r.payment_ref.slice(6))}>
                      Ver no Banco Inter
                    </Link>
                  ) : "Banco Inter"}
                </dd></div>
              )}
              {r.competence && <div><dt>Competência</dt><dd>{r.competence}</dd></div>}
              <div><dt>Criação</dt><dd>{r.dated}</dd></div>
              <div><dt>Valor do serviço</dt><dd>{money(r.amount)}</dd></div>
            </dl>
            {original && (
              <div className={styles.technical}>
                <Link href={link(original)} className={styles.configure}>Ver nota original <ArrowRight size={15} aria-hidden /></Link>
                <p>{r.replacement_reason}</p>
              </div>
            )}
            {r.replacement_id && (
              <div className={styles.technical}>
                <Link href={link(r.replacement_id)} className={styles.configure}>Ver substituição <ArrowRight size={15} aria-hidden /></Link>
                <p>{labels[r.replacement_state]}</p>
              </div>
            )}
            <details className={styles.technical}>
              <summary>Dados técnicos</summary>
              <dl className={styles.data}>
                <div><dt>Serviço</dt><dd>{r.config.code} · {r.config.service}</dd></div>
                <div><dt>Referência</dt><dd>{r.id}</dd></div>
                <div><dt>Origem</dt><dd>{r.payment_ref}</dd></div>
                {r.contract_id && <div><dt>Contrato</dt><dd>{r.contract_id}</dd></div>}
                {r.dps_id && <div><dt>Identificação da DPS</dt><dd>{r.dps_id}</dd></div>}
                {r.remote_id && <div><dt>{national ? "Chave de acesso" : "Emissor"}</dt><dd>{r.remote_id}</dd></div>}
              </dl>
            </details>
            {r.remote_id && (!national || ["issued", "cancelled", "replaced", "cancelling"].includes(r.state)) && (
              <div className={styles.row}>
                {(["pdf", "xml"] as const).map((format) => {
                  const url = national ? null : safeDocument(r[format]);
                  return (url || r.provider === "notaas" || national) && (
                    <a
                      key={format}
                      className={buttonVariants({ variant: "outline" })}
                      href={url ?? "/notas-fiscais/documento?id=" + r.id + "&format=" + format}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {national && format === "pdf" ? "Resumo em PDF" : "Abrir " + format.toUpperCase()}
                    </a>
                  );
                })}
              </div>
            )}
            {consultation && (
              <>
                <a className={styles.configure} href={consultation} target="_blank" rel="noopener noreferrer">
                  Consultar DANFSe oficial <ExternalLink size={15} aria-hidden />
                </a>
                <InvoiceShare
                  environment={env} provider={r.provider} state={r.state} number={r.number}
                  accessKey={r.remote_id} local={local}
                  contactId={inbox && r.whatsapp && !archived ? r.contact_id : undefined}
                />
              </>
            )}
            {r.timeline?.length > 0 && <InvoiceTimeline items={r.timeline} />}
          </div>
        </section>
        <section className={styles.panel}>
          <h3 className={styles.section}><Settings2 size={18} aria-hidden /> Emissão</h3>
          <div className={styles.body}>
            <dl className={styles.data}>
              <div><dt>Emissor</dt><dd>{providerName[r.provider as Config["provider"]]}</dd></div>
              <div><dt>Ambiente</dt><dd><Environment env={env} /></dd></div>
              {national && <div><dt>Código nacional</dt><dd>{r.config.code}</dd></div>}
              {national && r.config.national && (
                <>
                  <div><dt>CNPJ prestador</dt><dd>{r.config.national.cnpj}</dd></div>
                  <div><dt>Série da DPS</dt><dd>{r.config.national.series}</dd></div>
                </>
              )}
            </dl>
            {r.reason && <p className={styles.warning}>{r.reason}</p>}
            {inactive && !archived && <p className={styles.warning}>A nota pertence a outro emissor ou prestador. Confira a configuração fiscal antes de operar.</p>}
            {national && r.state === "unknown" && <p className={styles.warning}>A autorização está indefinida. Consulte a situação da DPS antes de criar uma nova nota para este serviço.</p>}
            {local && <p className={styles.warning}>Demonstração local. O envio ao emissor está bloqueado.</p>}
            {!archived && <form action={manage} className={styles.stack}>
              <input type="hidden" name="id" value={r.id} />
              {!inactive && (r.state === "review" || canCorrect) && (
                <>
                  <div className={styles.row}>
                    {!canCorrect && <Button formNoValidate variant="outline" name="action" value="verify">Conferir dados locais</Button>}
                    <Button formNoValidate variant="outline" name="action" value="refresh">{canCorrect ? "Reabrir com a configuração atual" : "Aplicar configuração atual"}</Button>
                  </div>
                  {canSend && !canCorrect && (
                    <>
                      <label>
                        <input name="confirm" type="checkbox" required />
                        {original ? "Confirmo a substituição da nota original" : "Confirmo a emissão"} em {env === "sandbox" ? "homologação, sem valor fiscal" : "produção"}.
                      </label>
                      <div className={styles.actions}>
                        <Button name="action" value="issue">
                          {env === "sandbox" && r.provider === "notaas" ? "Validar no Notaas" : national && env === "sandbox" ? "Emitir em homologação" : "Solicitar emissão"}
                        </Button>
                      </div>
                    </>
                  )}
                </>
              )}
              {canSend && canCheck && (
                <div className={styles.row}>
                  <Button name="action" value="status" formNoValidate variant="outline">Consultar situação</Button>
                </div>
              )}
            </form>}
            {!archived && national && original && (r.state === "review" || canCorrect) && (
              <details className={styles.technical}>
                <summary>Descartar substituição</summary>
                <form action={manage} className={styles.stack}>
                  <input type="hidden" name="id" value={r.id} />
                  <label><input type="checkbox" required name="confirm" /> Confirmo o descarte do rascunho. A nota original será mantida.</label>
                  <div className={styles.actions}>
                    <Button variant="destructive" name="action" value="discard">Descartar substituição</Button>
                  </div>
                </form>
              </details>
            )}
            {canSend && national && !original && r.state === "issued" && !r.replacement_id && (
              <details className={styles.technical}>
                <summary>Preparar substituição</summary>
                <form action={manage} className={styles.stack}>
                  <input type="hidden" name="id" value={r.id} />
                  <small>O cliente, a competência e o código de serviço serão mantidos. A nota original fica bloqueada para cancelamento enquanto a substituição estiver pendente.</small>
                  <label>
                    Descrição corrigida
                    <textarea name="description" rows={3} required minLength={2} maxLength={1000} defaultValue={r.title} />
                  </label>
                  <label>
                    Valor corrigido (R$)
                    <input type="number" inputMode="decimal" name="amount" required min="0.01" max="20000000" step="0.01" defaultValue={(r.amount / 100).toFixed(2)} />
                  </label>
                  <label>
                    Motivo da substituição
                    <textarea name="reason" rows={2} required minLength={15} maxLength={255} />
                  </label>
                  <label><input type="checkbox" required name="confirm" /> Confirmo a criação da substituição para revisão.</label>
                  <div className={styles.actions}>
                    <Button name="action" value="replace">Criar rascunho de substituição</Button>
                  </div>
                </form>
              </details>
            )}
            {canSend && r.state === "issued" && !r.replacement_id && (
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
