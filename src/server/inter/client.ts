// API Cobrança (Boleto com Pix) v3: https://developers.inter.co/references/cobranca-bolepix
import { z } from "zod";
import { validCnpj } from "@/lib/contact-lookup";
import { InterError, inconclusive, interRequest, type InterAccess } from "./transport";

export { InterError, inspectInterCredentials, type InterAccess } from "./transport";

const reference = z.string().regex(/^[a-zA-Z0-9_-]{1,15}$/);
const chargeId = z.string().regex(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
const cpfCnpj = z.string().regex(/^(?:\d{11}|\d{14})$/);
export function validInterDocument(value: string): boolean {
  if (!cpfCnpj.safeParse(value).success) return false;
  if (value.length === 14) return validCnpj(value);
  if (/^(\d)\1+$/.test(value)) return false;
  return [9, 10].every((length) => {
    const sum = [...value.slice(0, length)].reduce(
      (a, b, i) => a + Number(b) * (length + 1 - i), 0,
    );
    return ((sum * 10) % 11) % 10 === Number(value[length]);
  });
}
const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}]+$/u);
const payer = z.object({
  name: text(100),
  cpfCnpj: cpfCnpj.refine(validInterDocument),
  street: text(90),
  number: text(10),
  district: text(60),
  city: text(60),
  state: z.string().regex(/^(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/),
  zipCode: z.string().regex(/^\d{8}$/),
  complement: z.string().trim().max(30).regex(/^[^\p{Cc}]*$/u).nullish(),
  email: z.email().max(254).or(z.literal("")).nullish(),
});
const chargeInput = z.object({
  reference,
  amountCents: z.number().int().min(250).max(9_999_999_999),
  dueDate: z.iso.date(),
  description: z.string().trim().min(1).max(350),
  payer,
});
export type InterPayer = z.input<typeof payer>;
export type InterChargeInput = z.input<typeof chargeInput>;

export function validateInterInput(input: InterChargeInput) {
  const parsed = chargeInput.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    throw new InterError(
      field === "payer" ? "Confira o CPF/CNPJ, o nome, o e-mail e o endereço completo do pagador." :
      field === "amountCents" ? "O Inter aceita cobranças de R$ 2,50 a R$ 99.999.999,99." :
      "Confira a descrição, a referência e o vencimento da cobrança do Inter.",
      400, 0, true,
    );
  }
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const { year, month, day, hour } = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const today = [year, month, day].join("-");
  if (input.dueDate < today || (input.dueDate === today && Number(hour) >= 20))
    throw new InterError("Escolha uma data futura. Para vencer hoje, emita até as 19h59 de Brasília.", 400, 0, true);
  return parsed.data;
}

export async function createInterCharge(access: InterAccess, input: InterChargeInput): Promise<string> {
  const { reference, dueDate, amountCents, description, payer } = validateInterInput(input);
  const lines = description.replace(/\s+/g, " ").match(/.{1,70}/gu) ?? [];
  const data = await interRequest(access, "", "POST", {
    seuNumero: reference,
    valorNominal: amountCents / 100,
    dataVencimento: dueDate,
    numDiasAgenda: 0,
    formasRecebimento: ["BOLETO", "PIX"],
    mensagem: Object.fromEntries(lines.map((line, i) => ["linha" + (i + 1), line])),
    pagador: {
      nome: payer.name,
      cpfCnpj: payer.cpfCnpj,
      tipoPessoa: payer.cpfCnpj.length === 11 ? "FISICA" : "JURIDICA",
      endereco: payer.street,
      numero: payer.number,
      complemento: payer.complement || undefined,
      bairro: payer.district,
      cidade: payer.city,
      uf: payer.state,
      cep: payer.zipCode,
      email: payer.email || undefined,
    },
  });
  const result = z.object({ codigoSolicitacao: chargeId }).safeParse(data);
  if (!result.success) return inconclusive();
  return result.data.codigoSolicitacao;
}

// O Inter pode retornar os valores decimais como texto ou número.
const cents = z.union([z.string(), z.number()]).transform(String)
  .pipe(z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/))
  .transform((v) => {
    const [whole, fraction = ""] = v.split(".");
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  });

const detail = z.object({
  cobranca: z.object({
    codigoSolicitacao: chargeId,
    seuNumero: reference.nullish(),
    situacao: z.enum([
      "RECEBIDO", "A_RECEBER", "MARCADO_RECEBIDO", "ATRASADO", "CANCELADO",
      "EXPIRADO", "FALHA_EMISSAO", "EM_PROCESSAMENTO", "PROTESTO",
    ]),
    valorNominal: cents.nullish(),
    valorTotalRecebido: cents.nullish(),
    dataVencimento: z.iso.date().nullish(),
    dataSituacao: z.iso.date().nullish(),
    origemRecebimento: z.string().nullish(),
    pagador: z.object({ cpfCnpj: cpfCnpj.nullish() }).nullish(),
  }),
  boleto: z.object({ linhaDigitavel: z.string().regex(/^\d{47}$/).or(z.literal("")).nullish() }).nullish(),
  pix: z.object({ pixCopiaECola: text(4096).or(z.literal("")).nullish() }).nullish(),
});

export type InterCharge = {
  id: string;
  reference: string | null;
  status: z.infer<typeof detail>["cobranca"]["situacao"];
  amountCents: number | null;
  receivedCents: number | null;
  dueDate: string | null;
  cpfCnpj: string | null;
  paymentMethod: "PIX" | "BOLETO" | null;
  statusDate: string | null;
  pix: string | null;
  digitableLine: string | null;
};

export async function getInterCharge(access: InterAccess, id: string): Promise<InterCharge> {
  if (!chargeId.safeParse(id).success) throw new InterError("Código de cobrança inválido.", 400);
  const result = detail.safeParse(await interRequest(access, "/" + id));
  if (!result.success) return inconclusive();
  const { cobranca: c, pix, boleto } = result.data;
  if (c.codigoSolicitacao.toLowerCase() !== id.toLowerCase()) return inconclusive();
  if (!["EM_PROCESSAMENTO", "FALHA_EMISSAO"].includes(c.situacao) &&
      (!c.seuNumero || !c.pagador?.cpfCnpj || !c.valorNominal || !c.dataVencimento)) return inconclusive();
  return {
    id,
    status: c.situacao,
    reference: c.seuNumero ?? null,
    amountCents: c.valorNominal ?? null,
    receivedCents: c.valorTotalRecebido ?? null,
    dueDate: c.dataVencimento ?? null,
    cpfCnpj: c.pagador?.cpfCnpj ?? null,
    paymentMethod: c.origemRecebimento === "BOLETO" || c.origemRecebimento === "PIX" ? c.origemRecebimento : null,
    statusDate: c.dataSituacao ?? null,
    pix: pix?.pixCopiaECola || null,
    digitableLine: boleto?.linhaDigitavel || null,
  };
}

// Uma emissão sem resposta não pode disparar outro POST. Em caso de colisão
// de referência ou divergência, nenhum valor nem código de pagamento é usado.
export async function findInterCharge(
  access: InterAccess,
  input: Pick<InterChargeInput, "reference" | "amountCents" | "dueDate"> & { payer: Pick<InterPayer, "cpfCnpj"> },
): Promise<InterCharge | null> {
  if (!reference.safeParse(input.reference).success || !z.iso.date().safeParse(input.dueDate).success ||
      !cpfCnpj.safeParse(input.payer.cpfCnpj).success) throw new InterError("Dados de consulta inválidos.", 400);
  const query = new URLSearchParams({
    dataInicial: input.dueDate, dataFinal: input.dueDate,
    filtrarDataPor: "VENCIMENTO", seuNumero: input.reference, "paginacao.itensPorPagina": "2",
  });
  const result = z.object({
    cobrancas: z.array(z.object({ cobranca: z.object({ codigoSolicitacao: chargeId }) })),
    totalElementos: z.number().int().optional(),
    totalPaginas: z.number().int().optional(),
    ultimaPagina: z.boolean().optional(),
  }).safeParse(await interRequest(access, "?" + query));
  if (!result.success) return inconclusive();
  const { cobrancas, totalElementos, ultimaPagina, totalPaginas } = result.data;
  if (cobrancas.length > 1 || ultimaPagina === false || (totalElementos ?? 0) > 1 || (totalPaginas ?? 0) > 1)
    throw new InterError("Há mais de uma cobrança possível no Inter. Confira a referência antes de continuar.");
  if (!cobrancas[0]) return null;
  const charge = await getInterCharge(access, cobrancas[0].cobranca.codigoSolicitacao);
  if (charge.reference !== input.reference || charge.amountCents !== input.amountCents ||
      charge.dueDate !== input.dueDate || charge.cpfCnpj !== input.payer.cpfCnpj)
    throw new InterError("A cobrança do Inter não corresponde aos dados da solicitação. Confira os dados.");
  return charge;
}

export async function getInterPdf(access: InterAccess, id: string): Promise<Buffer> {
  if (!chargeId.safeParse(id).success) throw new InterError("Código de cobrança inválido.", 400);
  const parsed = z.object({ pdf: z.base64().min(8) }).safeParse(await interRequest(access, "/" + id + "/pdf"));
  if (!parsed.success) return inconclusive();
  const data = Buffer.from(parsed.data.pdf, "base64");
  if (data.subarray(0, 5).toString("ascii") !== "%PDF-") return inconclusive();
  return data;
}

const webhook = "/webhook";
function validWebhook(url: string) {
  if (url.length > 2048 || !url.startsWith("https://") || !URL.canParse(url)) return false;
  const parsed = new URL(url);
  return !parsed.username && !parsed.password && !parsed.hash && parsed.href === url;
}

export async function getInterWebhook(access: InterAccess): Promise<string | null> {
  try {
    const data = await interRequest(access, webhook);
    const parsed = z.object({ webhookUrl: z.string().refine(validWebhook) }).safeParse(data);
    if (!parsed.success) return inconclusive();
    return parsed.data.webhookUrl;
  } catch (error) {
    if (error instanceof InterError && error.httpStatus === 404) return null;
    throw error;
  }
}

export async function testInter(access: InterAccess) {
  await getInterWebhook(access);
}

// Não intercalar duas verificações/cadastros concorrentes da mesma conta.
const registering = new Set<string>();
export async function ensureInterWebhook(access: InterAccess, url: string): Promise<void> {
  if (!validWebhook(url)) throw new InterError("Use uma URL HTTPS válida para o webhook do Inter.", 400);
  const key = JSON.stringify([access.environment, access.account || access.clientId]);
  if (registering.has(key)) throw new InterError("Já existe uma configuração do webhook do Inter em andamento.");
  registering.add(key);
  try {
    const current = await getInterWebhook(access);
    if (current === url) return;
    if (current !== null)
      throw new InterError("A conta já possui outro webhook de cobrança. O CRM preservou a configuração existente.");
    await interRequest(access, webhook, "PUT", { webhookUrl: url });
    if (await getInterWebhook(access) !== url)
      throw new InterError("O Inter ainda não confirmou o webhook. Consulte novamente.");
  } finally {
    registering.delete(key);
  }
}
