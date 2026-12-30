import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { FinanceHeader } from "@/components/asaas/finance-header";
import { buttonVariants } from "@/components/ui/button";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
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
  }>;
}) {
  const viewer = await getSessionOrNull();
  if (!viewer) redirect("/login");
  const org = viewer.organizationId;
  if (!commerceAdmin(viewer) || !(await fiscalEnabled(org))) notFound();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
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
  const back = "/notas-fiscais" + (current.size ? "?" + current : "");
  const c = await settings(org);
  const env = c?.environment ?? "sandbox";
  const local = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const note = z.uuid().safeParse(params.nota);
  if (params.nota && !note.success) notFound();
  const setup = params.acao === "configurar";
  const create = params.acao === "nova";
  const history = !setup && !create && !note.success;
  const finance = asaasEnabled() && canUseModule(viewer, "finance");
  return (
    <div className={styles.page}>
      <div className={styles.stack}>
        <FinanceHeader
          active="notas"
          finance={finance}
          canWrite={canUseModule(viewer, "finance", true)}
          fiscal
          reminders={finance}
          actions={
            history ? (
              <Link
                className={buttonVariants()}
                href={back + (current.size ? "&" : "?") + "acao=nova"}
              >
                <Plus size={16} aria-hidden /> Nova nota
              </Link>
            ) : (
              <Link className={buttonVariants({ variant: "outline" })} href={back}>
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
        {setup || (create && !c) ? (
          <FiscalSetup
            config={c}
            local={local}
            fields={taxFields}
            preparing={create}
          />
        ) : create && c ? (
          <NewInvoice org={org} config={c} local={local} />
        ) : note.success ? (
          <InvoiceDetails org={org} env={env} id={note.data} local={local} />
        ) : (
          <InvoiceHistory
            org={org}
            env={env}
            provider={c?.provider}
            q={q}
            status={status}
            page={page}
          />
        )}
      </div>
    </div>
  );
}
