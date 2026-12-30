import { z } from "zod";
import type { Environment } from "./types";

export class BillingError extends Error {
  constructor(
    message: string,
    readonly status = 409
  ) {
    super(message);
  }
}
export class ProviderError extends BillingError {
  constructor(readonly httpStatus: number) {
    super(
      httpStatus === 401 || httpStatus === 403
        ? "O Asaas recusou a credencial. Confira a chave e o ambiente."
        : httpStatus === 400 || httpStatus === 422
          ? "O Asaas recusou os dados. Confira o CPF/CNPJ, o valor, a forma de pagamento e o vencimento."
          : "A resposta do Asaas foi inconclusiva. Use a opção de consultar a mesma cobrança.",
      502
    );
  }
  get rejected() {
    return [400, 401, 403, 422].includes(this.httpStatus);
  }
}
export type Access = { environment: Environment; key: string };
export async function requestAsaas<T>(
  access: Access,
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
  method: "GET" | "POST" | "DELETE" = body === undefined ? "GET" : "POST"
): Promise<T> {
  const origin =
    access.environment === "production"
      ? "https://api.asaas.com"
      : "https://api-sandbox.asaas.com";
  let response: Response;
  try {
    response = await fetch(origin + "/v3" + path, {
      method,
      cache: "no-store",
      redirect: "error",
      headers: {
        "User-Agent": "WordPane-CRM/Asaas",
        access_token: access.key,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new ProviderError(0);
  }
  if (!response.ok) throw new ProviderError(response.status);
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ProviderError(0);
  return parsed.data;
}
export const customerSchema = z.object({
  id: z.string().min(1),
  cpfCnpj: z.string(),
});
export const paymentSchema = z.object({
  id: z.string().min(1),
  customer: z.string(),
  status: z.string(),
  value: z.number(),
  externalReference: z.string().nullable(),
  billingType: z.string(),
  dueDate: z.string(),
  creditDate: z.iso.date().nullish().catch(null),
  paymentDate: z.iso.date().nullish().catch(null),
  clientPaymentDate: z.iso.date().nullish().catch(null),
  deleted: z.boolean().optional(),
  invoiceUrl: z.string().url().nullable().optional(),
});
export type Payment = z.infer<typeof paymentSchema>;
export function invoiceUrl(value: string | null | undefined): string | null {
  if (!value || value.length > 2048 || /[|\r\n]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      /(^|\.)asaas\.com(\.br)?$/i.test(url.hostname)
      ? url.href
      : null;
  } catch {
    return null;
  }
}
