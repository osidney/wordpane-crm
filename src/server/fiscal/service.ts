import { z } from "zod";
import { todayInBrazil } from "@/server/asaas/types";
import { testIdentity } from "./a1";
import { operateNational, nationalFile } from "./national";
import { audit, lockModule } from "./national-settings";
import { getSql } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { commerceEnabled, fiscalEnabled } from "@/server/commerce-access";
import { asaasEnabled, credentials } from "@/server/asaas/access";
import { readProfile, checkContact } from "@/server/asaas/profile";
import { interEnabled } from "@/server/inter/flag";
import { lockInterPayment } from "./inter";
import {
  config,
  type Config,
  issueBody,
  request,
  FiscalError,
  safeDocument,
} from "./provider";

export const labels: Record<string, string> = {
  review: "Aguardando revisão",
  sending: "Enviando",
  pending: "Processando",
  issued: "Autorizada",
  validated: "Validada em teste",
  cancelling: "Cancelamento solicitado",
  cancelled: "Cancelada",
  error: "Rejeitada",
  discarded: "Descartada",
  replaced: "Substituída",
  unknown: "Conferir no emissor",
};
type Input = {
  paymentId: string;
  contactId: string;
  amount: number;
  description: string;
  contractId?: string;
  serviceCode?: string;
  asaasId?: string;
  provider?: Config["provider"];
  competence?: string;
  review?: boolean;
  environment: "sandbox" | "production";
};
type Row = {
  revision: string;
  provider: string;
  id: string;
  contact_id: string;
  payment_ref: string;
  contract_id: string | null;
  config: Config;
  asaas_id: string | null;
  title: string;
  amount: number;
  state: string;
  remote_id: string | null;
};
export async function settings(org: string) {
  const [row] =
    await getSql()`select p.config,p.sandbox_key is not null sandbox,p.production_key is not null production,
    s.cnpj,s.expires_at,s.fingerprint,s.tested from fiscal_preferences p left join fiscal_signer s using(organization_id)
    where p.organization_id=${org}`;
  if (!row) return null;
  const c = config.parse(row.config);
  const expiry = new Date(row.expires_at);
  return {
    ...c,
    sandbox: Boolean(row.sandbox),
    production: Boolean(row.production),
    certificate: row.cnpj
      ? {
          cnpj: String(row.cnpj),
          expiresAt: expiry.toISOString(),
          days: Math.ceil((expiry.getTime() - Date.now()) / 86400000),
          tested:
            c.provider === "nacional" &&
            row.tested === testIdentity(c, row.fingerprint),
        }
      : null,
  };
}
export async function saveSettings(
  org: string,
  c: Config,
  key: string,
  owner = false,
) {
  const sql = getSql();
  const value = config.parse(c);
  if (value.provider === "nacional")
    throw new FiscalError("Use a configuração do Emissor Nacional.");
  const sealed = key ? JSON.stringify(encryptSecret(key)) : null;
  const sandbox = value.environment === "sandbox";
  if (
    process.env.WORDPANE_LOCAL_SIMULATOR === "1" &&
    (key || value.environment === "production")
  )
    throw new FiscalError(
      "Na demonstração use homologação e deixe a chave em branco.",
    );
  if (
    process.env.WORDPANE_LOCAL_SIMULATOR !== "1" &&
    value.provider === "notaas" &&
    !key &&
    !(await settings(org))?.[value.environment]
  )
    throw new FiscalError("Informe a chave do Notaas para este ambiente.");
  if (
    process.env.WORDPANE_LOCAL_SIMULATOR !== "1" &&
    value.provider === "asaas"
  ) {
    if (!asaasEnabled()) throw new FiscalError("Habilite o Asaas primeiro.");
    await credentials(org, value.environment);
  }
  const [saved] =
    await sql`insert into fiscal_preferences (organization_id,config,sandbox_key,production_key)
 values (${org},${JSON.stringify(value)}::text::jsonb,${sandbox ? sealed : null}::text::jsonb,${sandbox ? null : sealed}::text::jsonb)
 on conflict (organization_id) do update set config=excluded.config,sandbox_key=coalesce(excluded.sandbox_key,fiscal_preferences.sandbox_key),production_key=coalesce(excluded.production_key,fiscal_preferences.production_key),automatic_since=null
 where ${owner} or fiscal_preferences.config->>'provider'<>'nacional' returning organization_id`;
  if (!saved)
    throw new FiscalError(
      "Apenas o proprietário pode alterar o Emissor Nacional.",
    );
}
async function resolveKey(org: string, c: Config) {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    throw new FiscalError(
      "O ambiente local bloqueia o envio ao emissor. Use a revisão de dados.",
    );
  if (c.provider === "asaas") {
    if (!asaasEnabled()) throw new FiscalError("Conecte o Asaas.");
    return (await credentials(org, c.environment)).key;
  }
  const [row] =
    await getSql()`select sandbox_key,production_key from fiscal_preferences where organization_id=${org}`;
  const key =
    c.environment === "sandbox" ? row?.sandbox_key : row?.production_key;
  if (!key)
    throw new FiscalError("Configure a chave do Notaas para este ambiente.");
  return decryptSecret(key);
}

type Paid = Omit<Input, "environment"> & {
  id: string;
  name: string;
  due: string;
  interReference?: string | null;
};
// The selector and server action share the same tenant, payment and status checks.
// Recheck under the current environment before issuing a previously saved draft.
export async function receivedCharges(
  org: string,
  environment: Config["environment"],
  selection: string | null = null,
  currentId: string | null = null,
) {
  const sql = getSql();
  const [enabled, inter] = await Promise.all([
    commerceEnabled(org),
    interEnabled(org),
  ]);
  return sql<Paid[]>`
 with eligible as (
 select 'charge:'||a.id id,c.id as "contactId",c.name,a.description,a.amount_cents amount,a.provider_id as "asaasId",a.id as "paymentId",
 null::text as "contractId",null::text as "serviceCode",null::text as provider,a.due_date::text due,null::text as "interReference"
 from asaas_charge a
 join conversation v on v.organization_id=a.organization_id and v.id=a.conversation_id
 join contact c on c.organization_id=v.organization_id and c.id=v.contact_id and c.archived_at is null
 where a.organization_id=${org} and a.environment=${environment}
 and not v.is_test and a.provider_id is not null and a.create_state='ready'
 and a.payment_status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH','DUNNING_RECEIVED')
 union all
 select 'contract:'||b.payment_id,c.id,c.name,
 concat(case when o.part='setup' then 'Implantação · ' end,coalesce(nullif(t.snapshot->>'fiscalDescription',''),t.snapshot->>'name')),
 b.amount,b.payment_id,b.payment_id,t.id,t.snapshot->>'fiscalCode',t.snapshot->>'fiscalProvider',b.due::text,null
 from commerce_bill b
 join commerce_order o on o.organization_id=b.organization_id and o.id=b.order_id and o.environment=b.environment
 join commerce_contract t on t.organization_id=o.organization_id and t.id=o.contract_id
 join contact c on c.organization_id=t.organization_id and c.id=t.contact_id and c.archived_at is null
 where ${enabled} and b.organization_id=${org} and b.environment=${environment}
 and o.state='ready' and b.status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH')
 and t.state in ('accepted','active','ended') and b.amount=o.amount
 ${inter ? sql`union all
 select 'inter:'||i.id, c.id, coalesce(nullif(c.name,''),i.payer_name),i.description,
 i.amount_cents,null,'inter:'||i.id,null,null,'nacional',i.due_date::text,i.reference
 from inter_charge i
 join contact c on c.organization_id=i.organization_id and c.id=i.contact_id and c.archived_at is null
 where i.organization_id=${org} and i.environment=${environment}
 and i.state='paid' and i.paid_at is not null and not i.simulated and i.provider_id is not null` : sql``}
 )
 select * from eligible e where (${selection}::text is null or e.id=${selection})
 and not exists(select 1 from fiscal_invoice f where f.organization_id=${org} and f.environment=${environment}
 and (f.asaas_id=e."asaasId" or f.payment_ref=e."paymentId") and f.id is distinct from ${currentId}::uuid)
 order by e.due desc,e.name,e.id`;
}
export async function paidInvoice(org: string, input: Input) {
  if (input.paymentId.startsWith("inter:")) return;
  if (!(await fiscalEnabled(org))) return;
  const c = await settings(org);
  if (!c || input.environment !== c.environment || c.manualOnly) return;
  if (
    (c.provider === "nacional" || input.provider === "nacional") &&
    input.provider &&
    input.provider !== c.provider
  )
    return;
  const row = await draft(org, input, c);
  if (
    row &&
    c.automatic &&
    !input.review &&
    (!input.provider || input.provider === c.provider)
  ) {
    if (c.provider !== "nacional") return operate(org, row.id, "issue");
    try {
      await operate(org, row.id, "issue", undefined, "system");
    } catch (e) {
      await getSql()`update fiscal_invoice set reason=${e instanceof FiscalError ? e.message : "Confira a cobrança e o cadastro do contato."}
        where organization_id=${org} and id=${row.id} and state='review'`;
    }
  }
}
export async function draft(
  org: string,
  input: Input,
  c: Config,
  actor = "system",
) {
  if (
    !input.paymentId ||
    input.amount <= 0 ||
    !Number.isSafeInteger(input.amount) ||
    !input.description.trim() ||
    input.environment !== c.environment
  )
    throw new FiscalError("Revise o serviço, ambiente e valor.");
  await checkContact(org, input.contactId);
  const inter = input.paymentId.startsWith("inter:");
  if (inter && (actor === "system" || c.provider !== "nacional" || input.asaasId || input.contractId))
    throw new FiscalError("Prepare a cobrança do Inter para revisão no Emissor Nacional.");
  const payer = inter ? await readProfile(org, input.contactId) : null;
  if (
    (c.provider === "nacional" || input.provider === "nacional") &&
    input.provider &&
    input.provider !== c.provider
  )
    throw new FiscalError(
      "Confira o emissor previsto no contrato antes de gerar a nota.",
    );
  if (
    c.provider === "nacional" &&
    input.serviceCode &&
    input.serviceCode !== c.code
  )
    throw new FiscalError(
      "Use a configuração homologada para o código deste serviço.",
    );
  const prefs = config.parse({
    ...c,
    code: input.serviceCode || c.code,
    provider: input.provider || c.provider,
  });
  const competence =
    prefs.provider === "nacional"
      ? z.iso.date().parse(input.competence ?? todayInBrazil())
      : null;
  if (
    competence &&
    (competence > todayInBrazil() || input.description.length > 1000)
  )
    throw new FiscalError(
      "Revise a competência ou reduza a descrição a 1.000 caracteres.",
    );
  return getSql().begin(async (tx) => {
    if (competence) await lockModule(tx, org);
    if (inter)
      await lockInterPayment(tx, org, input.paymentId, c.environment, input.contactId, input.amount, payer?.cpfCnpj);
    const [row] = await tx<
      { id: string }[]
    >`insert into fiscal_invoice(organization_id,contact_id,contract_id,payment_ref,asaas_id,amount,title,config,provider,environment,competence)
      values (${org},${input.contactId},${input.contractId ?? null},${input.paymentId},${input.asaasId ?? null},${input.amount},${input.description},${JSON.stringify(prefs)}::text::jsonb,${prefs.provider},${prefs.environment},${competence}) on conflict do nothing returning id`;
    if (row && competence)
      await audit(tx, org, actor, "draft", prefs.environment, row.id, "review");
    return row;
  });
}
async function checkSource(org: string, row: Row) {
  await checkContact(org, row.contact_id);
  if (row.asaas_id && !row.payment_ref.startsWith("manual:")) {
    const [charge] = await receivedCharges(
      org,
      row.config.environment,
      (row.contract_id ? "contract:" : "charge:") + row.payment_ref,
      row.id,
    );
    if (
      !charge ||
      charge.contactId !== row.contact_id ||
      charge.amount !== row.amount ||
      charge.asaasId !== row.asaas_id ||
      charge.contractId !== row.contract_id
    )
      throw new FiscalError(
        "Pagamento indisponível ou alterado. Confira o contato e a cobrança.",
      );
  }
}

async function prepare(org: string, row: Row) {
  await checkSource(org, row);
  if (row.config.provider === "asaas" && !row.asaas_id) {
    const links =
      await getSql()`select customer_id from asaas_payer_link where organization_id=${org} and environment=${row.config.environment} and contact_id=${row.contact_id} and linked limit 2`;
    if (links.length === 1) row.asaas_id = links[0]!.customer_id;
  }
  return issueBody(
    row.config,
    row,
    row.config.provider === "notaas"
      ? await readProfile(org, row.contact_id)
      : null,
  );
}
export async function operate(
  org: string,
  id: string,
  action: "issue" | "cancel" | "status" | "verify",
  reason?: string,
  actor = "system",
) {
  const pg = getSql();
  const [row] = await pg<
    Row[]
  >`select *,updated_at::text revision from fiscal_invoice where organization_id=${org} and id=${id}`;
  if (!row || !(await fiscalEnabled(org)))
    throw new FiscalError("Nota indisponível.");
  if (row.provider === "nacional") {
    if (action === "verify" || action === "issue") await checkSource(org, row);
    await operateNational(org, row, action, actor, reason);
    return;
  }
  if (action === "verify") {
    await prepare(org, row);
    return;
  }
  if (
    (action === "issue" && row.state !== "review") ||
    (action === "cancel" &&
      (row.state !== "issued" ||
        !reason ||
        reason.length < 15 ||
        reason.length > 255)) ||
    (action !== "issue" && !row.remote_id)
  )
    throw new FiscalError("Ação indisponível. Revise a situação e o motivo.");
  const c = config.parse(row.config);
  if (action !== "status") {
    const active = await settings(org);
    if (
      !active ||
      active.environment !== c.environment ||
      active.provider !== c.provider
    )
      throw new FiscalError(
        "Confira o emissor e o ambiente ativos antes de continuar.",
      );
  }
  let attempted = false;
  let expected = row.state;
  try {
    const body =
      action === "issue"
        ? await prepare(org, row)
        : action === "cancel" && c.provider === "notaas"
          ? { invoiceId: row.remote_id, motivo: reason }
          : {};
    const key = await resolveKey(org, c);
    if (action !== "status") {
      expected = action === "issue" ? "sending" : "cancelling";
      const [claim] =
        await pg`update fiscal_invoice set state=${expected},updated_at=now(),reason=null where organization_id=${org} and id=${id} and state=${row.state} returning id`;
      if (!claim) return;
      attempted = true;
    }
    const data = await request(
      c,
      key,
      action,
      id,
      row.remote_id ?? undefined,
      body,
    );
    await pg`update fiscal_invoice set state=${data.state},reason=${data.reason},remote_id=${data.remote},number=coalesce(${data.number},number),pdf=coalesce(${data.pdf},pdf),xml=coalesce(${data.xml},xml),updated_at=now() where organization_id=${org} and id=${id} and state=${expected}`;
  } catch (error) {
    const known = error instanceof FiscalError;
    const message = known
      ? error.message
      : "Sem confirmação do emissor. Consulte a referência antes de qualquer nova tentativa.";
    const next = !attempted
      ? row.state
      : known
        ? row.state
        : action === "cancel"
          ? "cancelling"
          : "unknown";
    if (action === "status" || attempted || action === "issue")
      await pg`update fiscal_invoice set state=${next},reason=${message},updated_at=now() where organization_id=${org} and id=${id} and state=${expected}`;
    throw new FiscalError(message);
  }
}
export async function syncFiscal(org: string) {
  if (
    !(await fiscalEnabled(org)) ||
    process.env.WORDPANE_LOCAL_SIMULATOR === "1"
  )
    return;
  const pg = getSql();
  await pg`update fiscal_invoice set state='unknown',reason='Processamento interrompido. Consulte o emissor.' where organization_id=${org} and state='sending' and updated_at < now()-interval '10 minutes'`;
  const pending =
    await pg`select id from fiscal_invoice where organization_id=${org} and ((provider='nacional' and dps_id is not null and state in ('unknown','cancelling') and updated_at<now()-interval '5 minutes' and operation_started_at>now()-interval '7 days') or (provider<>'nacional' and remote_id is not null and ((state in ('pending','cancelling') and updated_at < now()-interval '1 minute') or (state='issued' and (pdf is null or xml is null) and updated_at < now()-interval '10 minutes' and created_at > now()-interval '1 day')))) order by updated_at limit 12`;
  for (const row of pending)
    await operate(org,row.id,"status").catch(async ()=>{
      await pg`update fiscal_invoice set updated_at=now() where organization_id=${org} and id=${row.id}
        and provider='nacional' and state in ('unknown','cancelling') and updated_at<now()-interval '5 minutes'`;
    });
}
type PortalInvoice = {
  id: string;
  number: string | null;
  title: string;
  amount: number;
  date: string;
  status: string;
  pdf: string | null;
  pdfLabel?: string;
  xml: string | null;
  contractId: string | null;
};
export async function portalInvoices(
  org: string,
  contactId: string,
): Promise<PortalInvoice[]> {
  if (!(await fiscalEnabled(org))) return [];
  const rows = await getSql()<
    (PortalInvoice & { provider: string })[]
  >`select id,provider,title,number,amount,(created_at at time zone 'America/Sao_Paulo')::date::text date,state status,pdf,xml,contract_id as "contractId" from fiscal_invoice where organization_id=${org} and contact_id=${contactId} and environment='production' and state in ('issued','cancelled','cancelling','replaced') order by created_at desc`;
  return rows.map(({ provider, ...r }) => ({
    ...r,
    status: labels[r.status]!,
    ...(provider === "nacional" ? { pdfLabel: "Resumo em PDF" } : {}),
    pdf:
      safeDocument(r.pdf) ??
      (provider === "notaas" || provider === "nacional"
        ? "/portal/nota?id=" + r.id + "&format=pdf"
        : null),
    xml:
      safeDocument(r.xml) ??
      (provider === "notaas" || provider === "nacional"
        ? "/portal/nota?id=" + r.id + "&format=xml"
        : null),
  }));
}

// When the Notaas CDN has not cached a copy, proxy the authenticated document.
// Never forward the project API key to a redirected URL.
export async function fiscalDocument(
  org: string,
  query: URLSearchParams,
  contactId: string | null,
) {
  const id = query.get("id"),
    format = query.get("format");
  const missing = () => new Response(null, { status: 404 });
  if (
    !id ||
    !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id) ||
    (format !== "xml" && format !== "pdf") ||
    !(await fiscalEnabled(org))
  )
    return missing();
  const national = await nationalFile(org, id, contactId, format);
  if (national) return national;
  const [row] =
    await getSql()`select remote_id,config from fiscal_invoice where organization_id=${org} and id=${id} and provider='notaas' and environment='production' and state in ('issued','cancelled','cancelling') and (${contactId}::text is null or contact_id=${contactId})`;
  if (!row || !/^[\w-]{1,180}$/.test(row.remote_id ?? "")) return missing();
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  try {
    const key = await resolveKey(org, config.parse(row.config));
    const response = await fetch(
      "https://platform.notaas.com.br/api/v1/invoices/" +
        row.remote_id +
        "/" +
        format,
      {
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
        headers: { "x-api-key": key },
      },
    );
    if (response.status === 302) {
      const location = safeDocument(response.headers.get("location"));
      if (location)
        return new Response(null, {
          status: 302,
          headers: { ...headers, Location: location },
        });
    }
    const mime = response.headers.get("content-type")?.split(";")[0]?.trim();
    if (
      response.ok &&
      mime &&
      (format === "pdf"
        ? mime === "application/pdf"
        : ["text/xml", "application/xml"].includes(mime))
    )
      return new Response(response.body, {
        headers: {
          ...headers,
          "Content-Type": mime,
          "Content-Disposition":
            'attachment; filename="nfse-' + id + "." + format + '"',
        },
      });
  } catch {
    /* Never include upstream error bodies or credentials. */
  }
  return new Response(
    "Documento indisponível no emissor. Tente novamente mais tarde.",
    { status: 503, headers },
  );
}
