import { z } from "zod";
import { apiError } from "@/lib/api";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { addressLookupFields, addressMatches, normalizeLookupCode, validCnpj, type LookupKind, type LookupValues } from "@/lib/contact-lookup";

const rawText = z.string().trim().nullish().transform(value => value ?? "");
const viaCep = z.object({
  cep: rawText, logradouro: rawText, bairro: rawText, localidade: rawText, uf: rawText,
  erro: z.union([z.boolean(), z.literal("true")]).optional(),
});
const brasilApi = z.object({
  cnpj: rawText, razao_social: rawText, nome_fantasia: rawText, email: rawText,
  cep: rawText, descricao_tipo_de_logradouro: rawText, logradouro: rawText, numero: rawText,
  complemento: rawText, bairro: rawText, municipio: rawText, uf: rawText,
});

class LookupNotFound extends Error {}

function providerUrl(kind: LookupKind, code: string) {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1" && process.env.CONTACT_LOOKUP_LOCAL_MOCK === "1") {
    return `http://simulador:8098/${kind}/${code}`;
  }
  return kind === "cnpj" ? `https://brasilapi.com.br/api/cnpj/v1/${code}` : `https://viacep.com.br/ws/${code}/json/`;
}

function present(values: LookupValues) {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value)) as LookupValues;
}

export function mapCnpj(raw: unknown, expected: string) {
  const data = brasilApi.parse(raw);
  if (normalizeLookupCode("cnpj", data.cnpj) !== expected || !data.razao_social) throw new Error("Resposta de CNPJ inválida.");
  const legalName = data.razao_social.slice(0, 120);
  const email = z.email().max(254).safeParse(data.email);
  const identity = { name: (data.nome_fantasia || legalName).slice(0, 120), companyName: legalName, email: email.success ? email.data : "" };
  if (data.uf.toUpperCase() === "EX") return present(identity);
  const cep = normalizeLookupCode("cep", data.cep);
  const street = data.logradouro;
  const streetType = data.descricao_tipo_de_logradouro;
  const label = streetType && street && !street.toLowerCase().startsWith(streetType.toLowerCase() + " ")
    ? streetType + " " + street : street;
  return present({
    ...identity,
    postalCode: cep.length === 8 ? cep.slice(0, 5) + "-" + cep.slice(5) : "",
    address: label.slice(0, 150),
    addressNumber: data.numero.slice(0, 20),
    complement: data.complemento.slice(0, 100),
    province: data.bairro.slice(0, 150),
    city: data.municipio.slice(0, 150),
    state: /^[A-Z]{2}$/i.test(data.uf) ? data.uf.toUpperCase() : "",
    country: data.uf || cep.length === 8 ? "Brasil" : "",
  });
}

export function mapCep(raw: unknown, expected: string) {
  const data = viaCep.parse(raw);
  if (data.erro) throw new LookupNotFound();
  if (normalizeLookupCode("cep", data.cep) !== expected || !data.localidade || !/^[A-Z]{2}$/i.test(data.uf))
    throw new Error("Resposta de CEP inválida.");
  return present({
    address: data.logradouro.slice(0, 150), province: data.bairro.slice(0, 150),
    city: data.localidade.slice(0, 150), state: data.uf.toUpperCase(), country: "Brasil",
  });
}

export async function lookupContactData(req: Request, kind: LookupKind, value: string, budget: string, eligible?: {
  cnpj: boolean; cep: boolean; existingPostalCode?: string;
}) {
  const code = normalizeLookupCode(kind, value);
  const label = kind.toUpperCase();
  if (kind === "cnpj" ? !validCnpj(code) : !/^\d{8}$/.test(code)) {
    return apiError(422, "invalid_lookup", `Confira o ${label} informado.`);
  }
  if (eligible && !eligible[kind]) return apiError(403, "lookup_unavailable", `A consulta de ${label} está indisponível para este link.`);
  if (!checkRateLimit(budget, { max: 25, windowMs: 60_000 }).allowed ||
      !checkRateLimit(`contact-lookup-ip:${clientIp(req.headers)}`, { max: 80, windowMs: 60_000 }).allowed)
    return apiError(429, "lookup_limit", "Aguarde um minuto antes de consultar novamente.");
  try {
    const result = await fetch(providerUrl(kind, code), {
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(4500)]),
      redirect: "error", cache: "no-store",
      // A BrasilAPI pode recusar o agente genérico "node" com HTTP 403.
      headers: { Accept: "application/json", "User-Agent": "WordPaneCRM/1.2 (+https://wordpanecrm.com.br)" },
    });
    if (result.status === 404) throw new LookupNotFound();
    if (!result.ok) throw new Error("Consulta indisponível");
    const raw: unknown = await result.json();
    const fields = kind === "cnpj" ? mapCnpj(raw, code) : mapCep(raw, code);
    if (eligible?.existingPostalCode && kind === "cnpj" && !addressMatches({ postalCode: eligible.existingPostalCode }, fields)) {
      for (const field of [...addressLookupFields, "postalCode"] as const) delete fields[field];
    }
    return Response.json({ fields }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const missing = error instanceof LookupNotFound;
    return apiError(missing ? 404 : 502, "lookup_unavailable", missing
      ? `${label} não encontrado. Confira o código ou preencha os dados manualmente.`
      : `A consulta de ${label} está indisponível. Tente novamente ou preencha os dados manualmente.`);
  }
}
