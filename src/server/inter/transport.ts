import { createHash, createPrivateKey, X509Certificate } from "node:crypto";
import { request } from "node:https";
import { z } from "zod";

export type InterAccess = {
  organizationId: string;
  environment: "sandbox" | "production";
  clientId: string;
  clientSecret: string;
  certificate: string;
  privateKey: string;
  account?: string | null;
};

export class InterError extends Error {
  constructor(
    message: string,
    readonly status = 409,
    readonly httpStatus = 0,
    readonly rejected = false,
  ) {
    super(message);
  }
}

const hosts = {
  sandbox: "cdpj-sandbox.partners.uatinter.co",
  production: "cdpj.partners.bancointer.com.br",
};
const scopes = ["boleto-cobranca.read", "boleto-cobranca.write"];

export function inspectInterCredentials(access: InterAccess): string {
  const valid = z.object({
    organizationId: z.string().min(1).max(256),
    environment: z.enum(["sandbox", "production"]),
    clientId: z.string().min(1).max(512).regex(/^\S+$/),
    clientSecret: z.string().min(1).max(4096).regex(/^\S+$/),
    account: z.string().regex(/^[1-9]\d{0,19}$/).nullish(),
    certificate: z.string().max(65536).regex(/^\s*-----BEGIN CERTIFICATE-----/),
    privateKey: z.string().max(32768).regex(/^\s*-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/),
  });
  if (!valid.safeParse(access).success)
    throw new InterError("Confira o ambiente, as credenciais, os arquivos PEM e a conta sem zeros à esquerda.", 400, 0, true);
  try {
    const cert = new X509Certificate(access.certificate);
    if (!cert.checkPrivateKey(createPrivateKey(access.privateKey))) throw new Error();
    const expires = Date.parse(cert.validTo);
    if (!(Date.parse(cert.validFrom) <= Date.now() && expires > Date.now()))
      throw new InterError("O certificado do Inter está vencido ou ainda não é válido.", 400, 0, true);
    return new Date(expires).toISOString();
  } catch (error) {
    if (error instanceof InterError) throw error;
    throw new InterError("Use o certificado e a chave privada correspondentes da integração Inter em PEM.", 400, 0, true);
  }
}

export function inconclusive(): never {
  throw new InterError("Retorno inconclusivo do Inter. Consulte a cobrança antes de tentar emitir novamente.", 502);
}

type Method = "GET" | "POST" | "PUT";

// Contenção local por integração e operação. A resposta 429 do Inter continua
// sendo a autoridade quando a conta também é usada por outros processos.
const calls = new Map<string, number[]>();
function checkLimit(access: InterAccess, path: string, method: Method) {
  const route = path.startsWith("/oauth/") ? "token"
    : path.endsWith("/webhook") ? "webhook"
    : path.endsWith("/pdf") ? "pdf"
    : path.includes("?") ? "list" : "charge";
  const limit = route === "token" || route === "webhook" ? 5 : access.environment === "sandbox" ? 10 : 120;
  const key = JSON.stringify([access.organizationId, access.environment, access.clientId, route, method]);
  const now = Date.now();
  const active = (calls.get(key) ?? []).filter((at) => at > now - 60000);
  if (active.length >= limit)
    throw new InterError("Limite de consultas do Inter atingido. Aguarde um minuto.", 429, 0, true);
  active.push(now);
  calls.delete(key);
  if (calls.size >= 1024) calls.delete(calls.keys().next().value!);
  calls.set(key, active);
}

// Somente hosts fixos do Inter, sem redirecionamentos. Não usar o agente
// global para não compartilhar conexões TLS entre contas.
async function transmit(
  access: InterAccess,
  path: string,
  method: Method,
  token?: string,
  body?: string,
): Promise<unknown> {
  checkLimit(access, path, method);
  const maxBytes = path.endsWith("/pdf") ? 10 * 1024 * 1024 : 1024 * 1024;
  const { status, buffer } = await new Promise<{ status: number; buffer: Buffer }>((resolve, reject) => {
    const req = request(
      {
        hostname: hosts[access.environment],
        method,
        path,
        agent: false,
        key: access.privateKey,
        cert: access.certificate,
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
        signal: AbortSignal.timeout(12000),
        headers: {
          Accept: "application/json",
          "User-Agent": "WordPane-CRM/Inter",
          ...(token && { Authorization: "Bearer " + token }),
          ...(token && access.account && { "x-conta-corrente": access.account }),
          ...(body && {
            "Content-Type": token ? "application/json" : "application/x-www-form-urlencoded",
            "Content-Length": Buffer.byteLength(body),
          }),
        },
      },
      (response) => {
        let size = 0;
        const chunks: Buffer[] = [];
        response.on("error", reject);
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            response.destroy();
            reject();
          } else chunks.push(chunk);
        });
        response.on("end", () => {
          if (!response.complete || !response.statusCode) return reject();
          resolve({ status: response.statusCode, buffer: Buffer.concat(chunks) });
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  }).catch(inconclusive);

  // As respostas de erro podem conter dados do pagador ou de autenticação.
  // Não incluir corpo, causa original, headers, URL ou certificado no erro.
  if (status < 200 || status >= 300) {
    if (status === 401 || status === 403 || (!token && status === 400)) {
      throw new InterError("O Inter recusou a conexão. Confira a conta, o certificado e as permissões de cobrança.", 502, status, true);
    }
    if (status === 429) throw new InterError("Limite de consultas do Inter atingido. Aguarde um minuto.", 429, status, true);
    if (status === 400 || status === 422)
      throw new InterError("O Inter recusou os dados. Confira o pagador, o valor e o vencimento e consulte a cobrança.", 422, status, true);
    throw new InterError("Não foi possível confirmar a operação no Inter. Consulte novamente.", 502, status);
  }
  if (status === 204) return null;
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    return inconclusive();
  }
}

const tokenSchema = z.object({
  access_token: z.string().regex(/^[\x21-\x7E]+$/).max(16384),
  expires_in: z.coerce.number().int().positive(),
  scope: z.string().optional(),
});
type Grant = { bearer: string; expiresAt: number };
const tokens = new Map<string, Grant>();
const refreshing = new Map<string, Promise<Grant>>();

async function authenticate(access: InterAccess): Promise<Grant> {
  const body = new URLSearchParams({
    client_id: access.clientId,
    client_secret: access.clientSecret,
    grant_type: "client_credentials",
    scope: scopes.join(" "),
  });
  const credentials = await transmit(access, "/oauth/v2/token", "POST", undefined, body.toString()).catch((error) => {
    // A consulta ao webhook só pode interpretar um 404 da cobrança como ausência.
    if (error instanceof InterError && error.rejected) throw error;
    throw new InterError("Não foi possível autenticar a integração do Inter.", 502, 0, true);
  });
  const reply = tokenSchema.safeParse(credentials);
  if (!reply.success) throw new InterError("O Inter não confirmou a autenticação.", 502, 0, true);
  const granted = reply.data.scope?.split(/\s+/);
  if (granted && !scopes.every((scope) => granted.includes(scope)))
    throw new InterError("Habilite a leitura e a emissão de cobranças na integração do Inter.", 403, 0, true);
  return {
    bearer: reply.data.access_token,
    expiresAt: Date.now() + Math.min(reply.data.expires_in, 3600) * 1000,
  };
}

async function grantFor(access: InterAccess, key: string) {
  const cached = tokens.get(key);
  if (cached && cached.expiresAt > Date.now() + 60000) return cached;
  const pending = refreshing.get(key);
  if (pending) return pending;
  const grant = authenticate(access).then((value) => {
    tokens.delete(key);
    if (tokens.size >= 128) tokens.delete(tokens.keys().next().value!);
    tokens.set(key, value);
    return value;
  }).finally(() => refreshing.delete(key));
  refreshing.set(key, grant);
  return grant;
}

// O Inter pede reutilização do token. A chave de cache considera organização,
// conta, ambiente e qualquer troca das credenciais, sem persistir o material PEM.
export async function interRequest(
  access: InterAccess,
  path: string,
  method: Method = "GET",
  data?: object,
): Promise<unknown> {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    throw new InterError("Consultas bancárias estão desativadas no simulador local.", 409, 0, true);
  inspectInterCredentials(access);
  const key = createHash("sha256").update(JSON.stringify([
    access.organizationId, access.environment, access.account, access.clientId,
    access.clientSecret, access.certificate, access.privateKey,
  ])).digest("hex");
  const grant = await grantFor(access, key);
  try {
    return await transmit(access, "/cobranca/v3/cobrancas" + path, method, grant.bearer, JSON.stringify(data));
  } catch (error) {
    if (error instanceof InterError && error.httpStatus === 401 && tokens.get(key) === grant)
      tokens.delete(key);
    // Requisições de emissão não são repetidas automaticamente.
    throw error;
  }
}
