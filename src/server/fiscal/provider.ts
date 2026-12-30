import { nationalIssuer } from "./national-config";
import { z } from "zod";
import type { BillingDetails } from "@/lib/billing-profile";
import { todayInBrazil } from "@/server/asaas/types";
export class FiscalError extends Error {}
export const environment = z.enum(["sandbox", "production"]);
export const provider = z.enum(["asaas", "notaas", "nacional"]);
export const taxFields = [
  "iss",
  "cofins",
  "csll",
  "inss",
  "ir",
  "pis",
] as const;
export const config = z
  .object({
    environment,
    provider,
    automatic: z.boolean(),
    manualOnly: z.boolean().optional(),
    national: nationalIssuer.optional(),
    code: z.string().trim().min(1).max(50),
    service: z.string().trim().min(2).max(150),
    useId: z.boolean(),
    taxes: z.record(z.string().min(1).max(90), z.unknown()),
  })
  .refine(
    (c) =>
      c.provider !== "nacional" ||
      (c.national &&
        /^\d{6}$/.test(c.code) &&
        !(c.automatic && (c.manualOnly || c.environment !== "production"))),
  );
export type Config = z.infer<typeof config>;
type Source = {
  id: string;
  title: string;
  amount: number;
  asaas_id: string | null;
};
export function issueBody(
  c: Config,
  row: Source,
  profile: BillingDetails | null,
) {
  if (c.provider === "nacional")
    throw new FiscalError("Use o conector do Emissor Nacional.");
  if (c.provider === "asaas") {
    if (!row.asaas_id || !/^(cus|pay)_[a-zA-Z0-9_-]+$/.test(row.asaas_id))
      throw new FiscalError(
        "Selecione a cobrança ou vincule o pagador no Asaas.",
      );
    if (
      typeof c.taxes.retainIss !== "boolean" ||
      typeof c.taxes.iss !== "number"
    )
      throw new FiscalError(
        "Informe retainIss e iss na configuração tributária.",
      );
    return {
      [row.asaas_id.startsWith("cus_") ? "customer" : "payment"]: row.asaas_id,
      serviceDescription: row.title,
      observations: "Referência CRM " + row.id,
      value: row.amount / 100,
      deductions: 0,
      effectiveDate: todayInBrazil(),
      [c.useId ? "municipalServiceId" : "municipalServiceCode"]: c.code,
      municipalServiceName: c.service,
      taxes: c.taxes,
      externalReference: row.id,
      updatePayment: false,
    };
  }
  if (!profile)
    throw new FiscalError(
      "Complete os dados de faturamento do contato antes da emissão.",
    );
  if (!/^\d{6}$/.test(c.code))
    throw new FiscalError(
      "Informe o código nacional do serviço com seis dígitos para o Notaas.",
    );
  return {
    referencia: row.id,
    dryRun: c.environment === "sandbox",
    servico: { descricao: row.title, codigo: c.code },
    valores: { total: row.amount / 100 },
    tomador: {
      nome: profile.name,
      [profile.cpfCnpj.length === 11 ? "cpf" : "cnpj"]: profile.cpfCnpj,
      endereco: {
        logradouro: profile.address,
        numero: profile.addressNumber,
        bairro: profile.province,
        cidade: profile.city,
        uf: profile.state,
        cep: profile.postalCode,
      },
    },
  };
}
const states: Record<string, string> = {
  SCHEDULED: "pending",
  SYNCHRONIZED: "pending",
  AUTHORIZED: "issued",
  PROCESSING_CANCELLATION: "cancelling",
  CANCELED: "cancelled",
  CANCELLATION_DENIED: "issued",
  ERROR: "error",
  queued: "pending",
  processing: "pending",
  issued: "issued",
  cancelled: "cancelled",
  cancelling: "cancelling",
  validated: "validated",
  error: "error",
};
export function safeDocument(value: unknown) {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
const identifier = z.string().regex(/^[\w-]{1,180}$/);
export function result(
  data: unknown,
  action: "issue" | "cancel" | "status",
  c: Config,
  id?: string,
) {
  if (c.provider === "nacional")
    throw new FiscalError("Use o conector do Emissor Nacional.");
  const d = z.record(z.string(), z.unknown()).parse(data);
  if (
    c.provider === "notaas" &&
    c.environment === "sandbox" &&
    action === "issue"
  ) {
    if (d.valid === false || d.success === false)
      throw new FiscalError(
        "A validação fiscal falhou. Confira os dados no Notaas.",
      );
    return {
      state: "validated",
      remote: null,
      number: null,
      pdf: null,
      xml: null,
      reason: null,
    };
  }
  const remote = identifier.parse(
    (c.provider === "asaas" ? d.id : d.invoiceId) ?? id,
  );
  if (id && remote !== id) throw new Error("Referência inesperada");
  const raw = String(d.status);
  if (
    c.provider === "notaas" &&
    c.environment === "production" &&
    d.ambiente === "homologacao"
  )
    throw new Error(
      "A chave pertence a um projeto de homologação. Confira o projeto no Notaas.",
    );
  const state =
    d.cancelOutcome === "pending_analysis"
      ? "cancelling"
      : Object.hasOwn(states, raw)
        ? states[raw]!
        : action === "cancel"
          ? "cancelling"
          : "pending";
  const denied =
    raw === "CANCELLATION_DENIED" || d.cancelOutcome === "rejected";
  const number =
    typeof d.numeroNfe === "string" &&
    d.numeroNfe.startsWith("NFS") &&
    typeof d.chNFSe === "string" &&
    /^\d{50}$/.test(d.chNFSe)
      ? d.chNFSe.slice(23, 36).replace(/^0+(?=\d)/, "")
      : (d.number ?? d.numeroNfe);
  return {
    state,
    remote,
    number: number == null ? null : String(number).slice(0, 100),
    pdf: safeDocument(d.pdfUrl),
    xml: safeDocument(d.xmlUrl),
    reason: denied
      ? "Cancelamento recusado. Confira a justificativa no emissor."
      : state === "error"
        ? "Emissão rejeitada. Verifique o cadastro fiscal e a rejeição no emissor."
        : null,
  };
}
export async function request(
  c: Config,
  key: string,
  action: "issue" | "cancel" | "status",
  rowId: string,
  remote?: string,
  payload?: unknown,
) {
  if (c.provider === "nacional")
    throw new FiscalError("Use o conector do Emissor Nacional.");
  const asaas = c.provider === "asaas";
  if (
    !asaas &&
    c.environment === "sandbox" &&
    (action !== "issue" ||
      (payload as { dryRun?: boolean } | undefined)?.dryRun !== true)
  )
    throw new FiscalError(
      "Na homologação do Notaas apenas a validação é permitida.",
    );
  const base = asaas
    ? c.environment === "sandbox"
      ? "https://api-sandbox.asaas.com/v3"
      : "https://api.asaas.com/v3"
    : "https://platform.notaas.com.br/api/v1";
  const id = action === "issue" ? undefined : identifier.parse(remote);
  const path = asaas
    ? "/invoices" +
      (id ? "/" + id : "") +
      (action === "cancel" ? "/cancel" : "")
    : action === "cancel"
      ? "/cancelar"
      : action === "status"
        ? "/invoices/" + id + "/status"
        : "/emitir";
  const response = await fetch(base + path, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      "User-Agent": "WordPane-CRM/NFSe",
      "Content-Type": "application/json",
      [asaas ? "access_token" : "x-api-key"]: key,
      ...(!asaas && action === "issue" ? { "Idempotency-Key": rowId } : {}),
    },
    method: action === "status" ? "GET" : "POST",
    body: action === "status" ? undefined : JSON.stringify(payload),
  });
  if (!response.ok) {
    if ([400, 401, 403, 422].includes(response.status))
      throw new FiscalError(
        [401, 403].includes(response.status)
          ? "Credencial recusada. Confira o ambiente e a chave."
          : "Dados recusados pelo emissor. Revise cadastro, serviço e tributos.",
      );
    throw new Error("Resposta inconclusiva");
  }
  return result(await response.json(), action, c, id);
}
