import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { FinanceHeader } from "@/components/asaas/finance-header";
import { buttonVariants } from "@/components/ui/button";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { interEnabled } from "@/server/inter/flag";
import { normalizeLookupCode, validCnpj } from "@/lib/contact-lookup";
import { readPreference } from "@/server/settings/center";
import { asaasEnabled } from "@/server/asaas/access";
import { commerceAdmin, fiscalEnabled } from "@/server/commerce-access";
import { labels, settings } from "@/server/fiscal/service";
import { taxFields } from "@/server/fiscal/provider";
import { FiscalSetup } from "./fiscal-setup";
import { InvoiceHistory } from "./invoice-history";
import { InvoiceDetails, NewInvoice } from "./invoice-forms";
import styles from "./fiscal.module.css";

export const dynamic = "force-dynamic";

const feedback: Record<string, string> = {
  salvo: "Configuração salva.",
  removido: "Certificado removido.",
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
    acao?: string;
    nota?: string;
    inter?: string;
    environment?: string;
  }>;
}) {
  const viewer = await getSessionOrNull();
  if (!viewer) redirect("/login");
  const org = viewer.organizationId;
  if (!commerceAdmin(viewer) || !(await fiscalEnabled(org))) notFound();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.replaceAll("\0", "").trim().slice(0, 100) : "";
  const status =
    typeof params.status === "string" &&
    (params.status === "pendencias" || Object.hasOwn(labels, params.status))
      ? params.status
      : "";
  const page = Math.max(1, Math.min(10000, parseInt(params.p || "1") || 1));
  const current = new URLSearchParams();
  if (q) current.set("q", q);
  if (status) current.set("status", status);
  if (page > 1) current.set("p", String(page));
  const [c, hasInter] = await Promise.all([settings(org), interEnabled(org)]);
  const local = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const note = z.uuid().safeParse(params.nota);
  if (params.nota && !note.success) notFound();
  const interId = z.uuid().optional().safeParse(params.inter);
  if (!interId.success) notFound();
  const inter = interId.data;
  if (inter) {
    if (!hasInter) notFound();
    const [linked] = await getSql()`
      select id,environment from fiscal_invoice
      where organization_id=${org} and payment_ref=${"inter:" + inter}
        and provider='nacional' and (${!local} or environment='sandbox') limit 1`;
    if (linked) redirect("/notas-fiscais?nota=" + linked.id + "&environment=" + linked.environment);
  }
  const setup = params.acao === "configurar";
  const create = params.acao === "nova" || !!inter;
  const activeEnv = local ? "sandbox" : c?.environment ?? "sandbox";
  const env = !local && !setup && !create && (params.environment === "production" || params.environment === "sandbox")
    ? params.environment : activeEnv;
  const archived = env !== activeEnv;
  if (archived) current.set("environment", env);
  const back = "/notas-fiscais" + (current.size ? "?" + current : "");
  const history = !setup && !create && !note.success;
  const finance = asaasEnabled() && canUseModule(viewer, "finance");
  const owner = viewer.role === "owner";
  const configure = setup || (create && (!c || (local && c.environment !== "sandbox")));
  const company = owner && configure && !local ? (await readPreference(org, "company")).data : null;
  const profile = company?.section === "company" ? company.value : null;
  const cnpj = profile ? normalizeLookupCode("cnpj", profile.document) : "";
  const suggested = profile && /^\d{14}$/.test(cnpj) && validCnpj(cnpj)
    ? { cnpj, name: profile.legal || profile.trade }
    : undefined;
  const certificate = c?.certificate;
  const days = certificate?.days ?? 0;
  const blocked = !local && days <= 0;
  const national = c?.provider === "nacional";
  return (
    <div className={styles.page}>
      <div className={styles.stack}>
        <FinanceHeader
          active="notas"
          inter={hasInter}
          finance={finance}
          canWrite={canUseModule(viewer, "finance", true)}
          fiscal
          reminders={finance}
          actions={
            history && archived ? (
              <Link className={buttonVariants({ variant: "outline" })} href="/notas-fiscais">
                <ArrowLeft size={16} aria-hidden /> Ambiente ativo
              </Link>
            ) : history ? (
              <Link
                className={buttonVariants()}
                href={back + (current.size ? "&" : "?") + "acao=nova"}
              >
                <Plus size={16} aria-hidden /> Nova nota
              </Link>
            ) : (
              <Link className={buttonVariants({ variant: "outline" })} href={inter ? "/banco-inter" : back}>
                <ArrowLeft size={16} aria-hidden /> Voltar
              </Link>
            )
          }
        />
        {params.erro ? (
          <p role="alert" className={styles.warning}>
            {String(params.erro).slice(0, 220)}
          </p>
        ) : params.ok && Object.hasOwn(feedback, params.ok) ? (
          <p role="status" className={styles.success}>{feedback[params.ok]}</p>
        ) : null}
        {archived && (
          <p className={styles.warning}>
            Histórico de {env === "production" ? "produção" : "homologação"} em modo de leitura. Para criar e alterar notas, volte ao ambiente ativo.
            <Link className={styles.inlineLink} href="/notas-fiscais">Voltar ao ambiente ativo</Link>
          </p>
        )}
        {national && !archived && !configure && !local && (days <= 30 || env === "sandbox") && (
          <div className={days <= 30 ? styles.warning : styles.success}>
            {blocked ? "Certificado A1 ausente ou vencido. O proprietário precisa configurar um certificado válido para voltar a emitir."
              : days <= 30 ? "O certificado A1 vence em " + days + (days === 1 ? " dia." : " dias.") + " Programe a renovação."
              : certificate?.tested ? "Homologação concluída. O proprietário já pode habilitar a produção."
              : "Ambiente de homologação. Crie uma nota de teste e solicite a emissão para validar a configuração."}
            {owner && <Link href="/notas-fiscais?acao=configurar" className={styles.inlineLink}>Configurar emissor</Link>}
          </div>
        )}
        {configure ? (
          <FiscalSetup
            config={c && {
              provider: c.provider, service: c.service, environment: c.environment,
              code: c.code, taxes: c.taxes, useId: c.useId, automatic: c.automatic,
              manualOnly: c.manualOnly, national: owner ? c.national : undefined,
              sandbox: c.sandbox, production: c.production,
              certificate: owner && !local && certificate ? {
                cnpj: certificate.cnpj, expiresAt: certificate.expiresAt, tested: certificate.tested, days,
              } : null,
            }}
            owner={owner}
            company={suggested}
            local={local}
            fields={taxFields}
            preparing={create}
            inter={inter}
          />
        ) : create && c ? (
          <NewInvoice org={org} config={c} local={local} inter={inter} />
        ) : note.success ? (
          <InvoiceDetails
            org={org} env={env} id={note.data} local={local} blocked={blocked} archived={archived}
            active={c ?? undefined} inbox={canUseModule(viewer, "inbox", true)} contacts={canUseModule(viewer, "contacts")}
          />
        ) : (
          <InvoiceHistory
            org={org}
            env={env}
            provider={archived ? undefined : c?.provider}
            archived={archived}
            local={local}
            q={q}
            status={status}
            page={page}
          />
        )}
      </div>
    </div>
  );
}
