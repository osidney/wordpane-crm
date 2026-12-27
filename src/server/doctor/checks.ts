import path from "node:path";
import postgres from "postgres";
import type { ZodIssue } from "zod";
import { getDb, PG_CONNECTION_OPTIONS, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { envSchema, safeParseEnv, type Env } from "@/lib/env";
import { leerConfigDespacho } from "@/server/brains/config";
import { GENERATED_SECRETS, PLACEHOLDER_PREFIX } from "@/server/doctor/init-env";
import { probeBucket, probeMediaDir } from "@/server/media-dir";
import { testConnection, type ConnectionCheck } from "@/server/whatsapp/connect";
import {
  getCredentialsByOrg,
  tokenLast4,
  type Credentials,
} from "@/server/whatsapp/credentials";

/**
 * `pnpm doctor` — las comprobaciones, una por línea, con el arreglo exacto de
 * cada ✗. Nada aquí imprime: devuelve resultados y el CLI (scripts/doctor.ts)
 * los formatea. Lo que toca red o disco recibe su sonda por parámetro para
 * poder probarse sin Postgres ni Meta.
 *
 * Regla de la casa (constitución I): jamás un secreto en la salida. De las
 * variables secretas solo se dice que están definidas y cuánto miden; de la
 * URL de la base, todo menos la contraseña; del token de WhatsApp, los
 * últimos 4 caracteres, como en la UI.
 */

export type CheckStatus = "ok" | "fail" | "warn" | "skip";

export type CheckResult = {
  status: CheckStatus;
  label: string;
  detail?: string;
  /** Comando o acción exacta para arreglarlo (en todo ✗ y en los avisos). */
  fix?: string;
};

/* ---------- Variables de entorno ---------- */

/**
 * Las variables que el arranque exige: las del esquema sin default ni
 * `.optional()`. Derivadas del esquema, no copiadas: si env.ts gana una
 * obligatoria, el doctor la comprueba solo.
 */
export function requiredEnvKeys(): string[] {
  return Object.entries(envSchema.shape)
    .filter(([, type]) => !type.isOptional())
    .map(([key]) => key);
}

/** Variables cuyo valor jamás se imprime (ni entero ni en parte). */
const SECRET_KEYS = new Set<string>([
  ...Object.keys(GENERATED_SECRETS),
  "DATABASE_URL",
  "OPENROUTER_API_TOKEN",
  "META_APP_SECRET",
  "BOT_API_KEY",
]);

const FIX: Record<string, string> = {
  APP_BASE_URL:
    "Defina APP_BASE_URL=https://crm.exemplo.com em .env. Para o Caddy local, use https://localhost.",
  DATABASE_URL:
    "Defina DATABASE_URL=postgresql://postgres:<POSTGRES_PASSWORD>@postgres:5432/vocero em .env. No desenvolvimento fora do Compose, use o hostname do banco local.",
  DOMAIN:
    "Defina DOMAIN=crm.exemplo.com em .env para o HTTPS do Caddy. Para um teste local com Caddy, use localhost.",
};

export function fixFor(key: string): string {
  if (key in GENERATED_SECRETS) {
    const { openssl } = GENERATED_SECRETS[key as keyof typeof GENERATED_SECRETS];
    const extra = key === "POSTGRES_PASSWORD" ? " (use também em DATABASE_URL)" : "";
    return `Em uma instalação nova, execute ${openssl} e salve o valor em .env${extra}. O comando pnpm init-env gera os segredos de um novo arquivo.`;
  }
  return FIX[key] ?? "Consulte a variável em .env.example";
}

/** `postgresql://usuario:***@host:puerto/base` — todo menos la contraseña. */
export function redactDatabaseUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.username || "?"}:***@${u.host}${u.pathname}`;
  } catch {
    return "(URL inválida)";
  }
}

export function describeValue(key: string, value: string): string {
  if (key === "DATABASE_URL") return redactDatabaseUrl(value);
  if (SECRET_KEYS.has(key)) return `definida (${value.length} caracteres)`;
  return value;
}

/**
 * El mensaje de zod en español y sin el valor (zod no lo incluye, pero por si
 * acaso). Zod 4 ya no dice qué recibió: si falta se sabe por `value`.
 */
export function translateIssue(issue: ZodIssue, value?: string): string {
  switch (issue.code) {
    case "invalid_type":
      return value === undefined
        ? "ausente"
        : `tipo inválido (esperado ${issue.expected})`;
    case "invalid_format":
      return issue.format === "url"
        ? "URL inválida. Use http:// ou https://"
        : issue.message;
    case "too_small":
      return `valor curto. Mínimo de ${issue.minimum} caracteres`;
    default:
      return issue.message;
  }
}

function hasPlaceholder(value: string | undefined): value is string {
  return typeof value === "string" && value.includes(PLACEHOLDER_PREFIX);
}

function checkVar(
  key: string,
  value: string | undefined,
  issue: ZodIssue | undefined,
  required: boolean
): CheckResult {
  if (hasPlaceholder(value)) {
    return {
      status: "fail",
      label: key,
      detail: `contém o valor de exemplo (${PLACEHOLDER_PREFIX}…)`,
      fix: fixFor(key),
    };
  }
  if (issue) {
    return { status: "fail", label: key, detail: translateIssue(issue, value), fix: fixFor(key) };
  }
  const present = typeof value === "string" && value !== "";
  if (!present) {
    return required
      ? { status: "fail", label: key, detail: "ausente", fix: fixFor(key) }
      : { status: "skip", label: key, detail: "opcional, sem valor configurado" };
  }
  return { status: "ok", label: key, detail: describeValue(key, value) };
}

export type EnvEvaluation = { results: CheckResult[]; env: Env | null };

/**
 * Pasa el entorno por el MISMO esquema que el arranque (safeParseEnv) y
 * devuelve una línea por variable obligatoria, más una por cada opcional que
 * tenga un problema (también tumban el arranque) o siga con su placeholder.
 */
export function evaluateEnv(source: Record<string, string | undefined>): EnvEvaluation {
  const parsed = safeParseEnv(source);
  const issues = new Map<string, ZodIssue>();
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !issues.has(key)) issues.set(key, issue);
    }
  }

  const results: CheckResult[] = [];
  const seen = new Set<string>();
  for (const key of requiredEnvKeys()) {
    seen.add(key);
    results.push(checkVar(key, source[key], issues.get(key), true));
  }
  for (const [key, issue] of issues) {
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(checkVar(key, source[key], issue, false));
  }
  for (const [key, value] of Object.entries(source)) {
    if (seen.has(key) || !hasPlaceholder(value)) continue;
    if ((COMPOSE_ONLY_KEYS as readonly string[]).includes(key)) continue; // las lista evaluateComposeEnv
    seen.add(key);
    results.push(checkVar(key, value, undefined, false));
  }
  return { results, env: parsed.success ? parsed.data : null };
}

/** Variables que no lee la app pero sí docker-compose.yml (Ruta B). */
export const COMPOSE_ONLY_KEYS = ["DOMAIN", "POSTGRES_PASSWORD"] as const;

export function evaluateComposeEnv(source: Record<string, string | undefined>): CheckResult[] {
  const results: CheckResult[] = [];
  for (const key of COMPOSE_ONLY_KEYS) {
    const value = source[key];
    if (hasPlaceholder(value)) {
      results.push(checkVar(key, value, undefined, true));
    } else if (typeof value === "string" && value !== "") {
      results.push({ status: "ok", label: key, detail: describeValue(key, value) });
    } else {
      results.push({
        status: "skip",
        label: key,
        detail: "variável de Docker Compose sem valor configurado",
        fix: fixFor(key),
      });
    }
  }

  // docker compose arma la DATABASE_URL de la app con POSTGRES_PASSWORD; la
  // de .env solo la leen pnpm dev y este doctor. Si no coinciden, lo que se
  // prueba aquí no es lo que correrá en el contenedor.
  const password = source.POSTGRES_PASSWORD;
  const url = source.DATABASE_URL;
  if (password && url && !hasPlaceholder(password) && !hasPlaceholder(url)) {
    try {
      const u = new URL(url);
      if (u.hostname === "postgres" && decodeURIComponent(u.password) !== password) {
        results.push({
          status: "warn",
          label: "POSTGRES_PASSWORD",
          detail: "a senha difere da que está em DATABASE_URL",
          fix: "Use a mesma senha em POSTGRES_PASSWORD e DATABASE_URL. O Docker Compose usa POSTGRES_PASSWORD para a aplicação e o banco.",
        });
      }
    } catch {
      // la URL inválida ya salió como ✗ en evaluateEnv
    }
  }
  return results;
}

/* ---------- Base de datos ---------- */

export type DbProbe = (url: string) => Promise<void>;

/** Un `select 1` con las mismas opciones de conexión que la app. */
export const probeDatabase: DbProbe = async (url) => {
  const sql = postgres(url, { max: 1, connect_timeout: 5, ...PG_CONNECTION_OPTIONS });
  try {
    await sql`select 1`;
  } finally {
    await sql.end({ timeout: 1 }).catch(() => {});
  }
};

export async function checkDatabase(
  url: string,
  probe: DbProbe = probeDatabase
): Promise<CheckResult> {
  const started = Date.now();
  try {
    await probe(url);
    return {
      status: "ok",
      label: "DATABASE_URL",
      detail: `select 1 respondeu em ${Date.now() - started} ms (${redactDatabaseUrl(url)})`,
    };
  } catch (err) {
    return describeDbError(err, url);
  }
}

export function describeDbError(err: unknown, url: string): CheckResult {
  const code = String((err as { code?: unknown } | null)?.code ?? "");
  const message = err instanceof Error ? err.message : String(err);
  let hostname = "";
  try {
    hostname = new URL(url).hostname;
  } catch {}
  const where = redactDatabaseUrl(url);
  const label = "DATABASE_URL";

  if ((code === "ENOTFOUND" || code === "EAI_AGAIN") && hostname === "postgres") {
    return {
      status: "skip",
      label,
      detail: `o host postgres pertence à rede interna do Docker Compose (${where})`,
      fix: "Execute docker compose up -d no ambiente escolhido e consulte docker compose ps, docker compose logs app e /api/health",
    };
  }
  switch (code) {
    case "ECONNREFUSED":
      return {
        status: "fail",
        label,
        detail: `nenhum serviço aceitou a conexão em ${where}`,
        fix: "Inicie o PostgreSQL com docker compose up -d postgres ou confira o host e a porta em DATABASE_URL. Em desenvolvimento, use docker-compose.dev.yml",
      };
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return {
        status: "fail",
        label,
        detail: `falha ao resolver o hostname (${where})`,
        fix: "Confira o hostname em DATABASE_URL. Use localhost com docker-compose.dev.yml ou postgres dentro da rede do Compose",
      };
    case "CONNECT_TIMEOUT":
      return {
        status: "fail",
        label,
        detail: `sem resposta em 5 s (${where})`,
        fix: "Confira o status do PostgreSQL e a conexão à sua porta",
      };
    case "28P01":
    case "28000":
      return {
        status: "fail",
        label,
        detail: `usuário ou senha recusados (${where})`,
        fix: "Confira a senha do PostgreSQL em DATABASE_URL e POSTGRES_PASSWORD. Um volume existente mantém a senha definida ao criar o banco",
      };
    case "3D000":
      return {
        status: "fail",
        label,
        detail: `banco de dados inexistente (${where})`,
        fix: "Confira o nome do banco em DATABASE_URL. O Compose cria o banco definido em POSTGRES_DB quando inicializa um volume novo",
      };
    default:
      return {
        status: "fail",
        label,
        detail: `${message} (${where})`,
        fix: "Confira DATABASE_URL em .env e o estado do PostgreSQL",
      };
  }
}

/* ---------- Adjuntos ---------- */

/**
 * El mismo sondeo que hacen el arranque y `/api/health` (`mediaWritable`,
 * #82): escribir de verdad y borrar el rastro. Sin caché: aquí se quiere la
 * respuesta de ahora.
 */
export async function checkMediaDir(dir: string): Promise<CheckResult> {
  const media = await probeMediaDir(path.resolve(dir));
  if (media.writable) {
    return { status: "ok", label: "MEDIA_DIR", detail: `${media.dir} permite escrita` };
  }
  return {
    status: "fail",
    label: "MEDIA_DIR",
    detail: `Falha ao gravar anexos, logotipo e ícone em ${media.dir} (${media.code})`,
    fix: "Em desenvolvimento, defina um MEDIA_DIR gravável. No Docker, monte o volume persistente em /data. A imagem grava a mídia em /data/media",
  };
}

/* ---------- WhatsApp (Meta) ---------- */

export type StoredWhatsApp = {
  organization: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  /** null = la fila existe pero no se pudo descifrar con la ENCRYPTION_KEY actual. */
  credentials: Credentials | null;
};

/**
 * Las conexiones guardadas, organización por organización y por la misma
 * puerta que usa la app (getCredentialsByOrg: query acotada + descifrado).
 * Esta instalación no tiene credenciales de WhatsApp en el entorno: viven cifradas
 * en la base.
 */
export async function loadWhatsAppCredentials(): Promise<StoredWhatsApp[]> {
  const db = getDb();
  const orgs = await db
    .select({ id: schema.organization.id, name: schema.organization.name })
    .from(schema.organization);
  const out: StoredWhatsApp[] = [];
  for (const org of orgs) {
    try {
      const credentials = await getCredentialsByOrg(org.id);
      if (!credentials) continue;
      out.push({
        organization: org.name,
        phoneNumberId: credentials.phoneNumberId,
        displayPhoneNumber: credentials.displayPhoneNumber,
        credentials,
      });
    } catch (err) {
      // La fila está, pero el token no descifra: ENCRYPTION_KEY distinta.
      // Cualquier otro error (tabla ausente, BD caída) sí sube.
      if (!isDecryptError(err)) throw err;
      const rows = await db
        .select({
          phoneNumberId: schema.metaCredentials.phoneNumberId,
          displayPhoneNumber: schema.metaCredentials.displayPhoneNumber,
        })
        .from(schema.metaCredentials)
        .where(scoped(schema.metaCredentials.organizationId, org.id))
        .limit(1);
      const row = rows[0];
      if (row) {
        out.push({ organization: org.name, ...row, credentials: null });
      }
    }
  }
  return out;
}

function isDecryptError(err: unknown): boolean {
  // GCM con otra clave: "Unsupported state or unable to authenticate data".
  const message = err instanceof Error ? err.message : "";
  return /unable to authenticate|unsupported state|ENCRYPTION_KEY/i.test(message);
}

export type WhatsAppDeps = {
  load?: () => Promise<StoredWhatsApp[]>;
  test?: (phoneNumberId: string, token: string) => Promise<ConnectionCheck>;
};

/**
 * Una llamada de prueba a Meta por conexión guardada, con el mismo
 * testConnection del wizard (GET del número con el token). Sin conexión
 * guardada no es un fallo: WhatsApp se conecta desde la app.
 */
export async function checkWhatsApp(deps: WhatsAppDeps = {}): Promise<CheckResult[]> {
  const load = deps.load ?? loadWhatsAppCredentials;
  const test = deps.test ?? testConnection;

  let stored: StoredWhatsApp[];
  try {
    stored = await load();
  } catch (err) {
    const code = String((err as { code?: unknown } | null)?.code ?? "");
    if (code === "42P01") {
      return [
        {
          status: "skip",
          label: "WhatsApp",
          detail: "As tabelas serão criadas pelas migrações ao iniciar a aplicação",
          fix: "Execute docker compose up -d ou pnpm db:migrate em desenvolvimento. Depois execute pnpm doctor novamente",
        },
      ];
    }
    return [
      {
        status: "warn",
        label: "WhatsApp",
        detail: `Falha ao consultar as conexões salvas: ${err instanceof Error ? err.message : String(err)}`,
        fix: "Confira a conexão com o banco",
      },
    ];
  }

  if (stored.length === 0) {
    return [
      {
        status: "skip",
        label: "WhatsApp",
        detail: "Nenhuma conexão com a Meta configurada. Você pode conectar seu canal em Configurações → WhatsApp",
      },
    ];
  }

  const results: CheckResult[] = [];
  for (const item of stored) {
    const label = `WhatsApp ${item.displayPhoneNumber ?? item.phoneNumberId} (${item.organization})`;
    if (!item.credentials) {
      results.push({
        status: "fail",
        label,
        detail: "Falha ao descriptografar o token. Confira a ENCRYPTION_KEY da instalação",
        fix: "Restaure a ENCRYPTION_KEY original ou cadastre novamente o token em Configurações → WhatsApp",
      });
      continue;
    }
    const { token, phoneNumberId } = item.credentials;
    let check: ConnectionCheck;
    try {
      check = await test(phoneNumberId, token);
    } catch (err) {
      results.push({
        status: "warn",
        label,
        detail: `Falha na verificação da Meta: ${err instanceof Error ? err.message : String(err)}`,
        fix: "Tente novamente em alguns minutos",
      });
      continue;
    }
    if (check.ok) {
      const name = check.verifiedName ? ` (${check.verifiedName})` : "";
      results.push({
        status: "ok",
        label,
        detail: `A Meta respondeu ${check.displayPhoneNumber}${name} · token …${tokenLast4(token)}`,
      });
    } else if (check.code === "invalid_token") {
      results.push({
        status: "fail",
        label,
        detail: `${check.message} (token …${tokenLast4(token)})`,
        fix: "Cadastre um token válido da Meta em Configurações → WhatsApp",
      });
    } else if (check.code === "meta_unavailable") {
      results.push({ status: "warn", label, detail: check.message, fix: "Tente novamente em alguns minutos" });
    } else {
      results.push({
        status: "fail",
        label,
        detail: check.message,
        fix: "Confira o Phone Number ID e o token em Configurações → WhatsApp",
      });
    }
  }
  return results;
}

/* ---------- IA (opcional) ---------- */

export function checkAi(env: Env): CheckResult {
  if (!env.OPENROUTER_API_TOKEN) {
    return {
      status: "skip",
      label: "OPENROUTER_API_TOKEN",
      detail: "Chave de IA opcional ausente no ambiente. O CRM também aceita credenciais nas configurações de IA",
      fix: "Para configurar a IA pelo ambiente, defina OPENROUTER_API_TOKEN e OPENROUTER_MODEL em .env",
    };
  }
  if (!env.OPENROUTER_MODEL) {
    return {
      status: "warn",
      label: "OPENROUTER_API_TOKEN",
      detail: "Chave configurada. Escolha o modelo em OPENROUTER_MODEL",
      fix: "Defina OPENROUTER_MODEL em .env usando o identificador do seu provedor",
    };
  }
  const judge = env.OPENROUTER_JUDGE_MODEL ? ` · avaliador ${env.OPENROUTER_JUDGE_MODEL}` : "";
  return {
    status: "ok",
    label: "OPENROUTER_API_TOKEN",
    detail: `definida · modelo ${env.OPENROUTER_MODEL}${judge}`,
  };
}

/* ---------- Despacho al cerebro (opcional) ---------- */

/**
 * 021 — `BRAIN_DISPATCH_URL` mal puesta no tumba nada: el despacho queda
 * inactivo y contesta el agente incluido, como en 1.5. Por eso es un aviso y
 * no una ✗: es justo el caso que alguien busca cuando «el cerebro no recibe
 * nada». Nunca se imprime la URL entera (puede llevar ruta con secreto).
 */
export function checkDispatch(
  source: Record<string, string | undefined>
): CheckResult {
  const config = leerConfigDespacho(source);
  const label = "BRAIN_DISPATCH_URL";
  if (config.active) {
    return {
      status: "ok",
      label,
      detail: `O CRM envia os turnos para ${config.host} com a assinatura de BOT_API_KEY`,
    };
  }
  if (config.problem === "url") {
    return {
      status: "warn",
      label,
      detail: "Despacho inativo. Informe uma URL HTTP ou HTTPS sem credenciais no endereço",
      fix: "Defina BRAIN_DISPATCH_URL=http://nea:8000/vocero/dispatch para usar a rede interna da Elo",
    };
  }
  if (config.problem === "sin_llave") {
    return {
      status: "warn",
      label,
      detail: `Despacho para ${config.host} inativo. Defina BOT_API_KEY com pelo menos 16 caracteres`,
      fix: "Em .env, preencha BOT_API_KEY= com a chave compartilhada com o agente",
    };
  }
  return {
    status: "skip",
    label,
    detail: "Envio ao agente externo desativado",
  };
}

/* ---------- Salida ---------- */

const MARK: Record<CheckStatus, string> = { ok: "✓", fail: "✗", warn: "!", skip: "-" };

export function formatResult(r: CheckResult): string {
  const head = `${MARK[r.status]} ${r.label}${r.detail ? ` — ${r.detail}` : ""}`;
  return r.fix && r.status !== "ok" ? `${head}\n    → ${r.fix}` : head;
}

export function summarize(results: CheckResult[]) {
  const count = (status: CheckStatus) => results.filter((r) => r.status === status).length;
  const fail = count("fail");
  return { ok: count("ok"), fail, warn: count("warn"), skip: count("skip"), exitCode: fail > 0 ? 1 : 0 };
}

/**
 * 037 — Con `MEDIA_STORE=bucket`, el mismo sondeo que el arranque: escribir y
 * borrar un objeto en el bucket. Sin la bandera no se menciona (constitución
 * II.3.1: apagado, el conector no existe). Solo enseña el host, nunca llaves.
 */
export async function checkMediaBucket(env: Record<string, string | undefined>): Promise<CheckResult | null> {
  if ((env.MEDIA_STORE ?? "").trim().toLowerCase() !== "bucket") return null;
  const label = "Bucket de anexos";
  const { MEDIA_BUCKET_ENDPOINT: endpoint, MEDIA_BUCKET_NAME: bucket, MEDIA_BUCKET_KEY_ID: keyId, MEDIA_BUCKET_SECRET: secret } = env;
  if (!endpoint || !bucket || !keyId || !secret) {
    return {
      status: "fail",
      label,
      detail: "Configuração do bucket incompleta. Os anexos serão gravados em disco",
      fix: "Defina MEDIA_BUCKET_ENDPOINT, MEDIA_BUCKET_NAME, MEDIA_BUCKET_KEY_ID e MEDIA_BUCKET_SECRET. Configure MEDIA_BUCKET_REGION quando exigida pelo provedor",
    };
  }
  let host: string;
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("protocolo");
    host = url.host;
  } catch {
    return { status: "fail", label, detail: "MEDIA_BUCKET_ENDPOINT precisa ser uma URL HTTP ou HTTPS", fix: "Por exemplo, http://minio:9000 ou https://<conta>.r2.cloudflarestorage.com" };
  }
  const r = await probeBucket({
    endpoint: endpoint.replace(/\/+$/, ""),
    bucket,
    accessKeyId: keyId,
    secretAccessKey: secret,
    region: env.MEDIA_BUCKET_REGION || "auto",
  });
  if (r.writable) return { status: "ok", label, detail: `${host}/${bucket} aceita gravações` };
  return {
    status: "fail",
    label,
    detail: `${host}/${bucket} recusou a gravação (${r.code}). O armazenamento em disco está ativo`,
    fix: "Confira o nome do bucket, a região e a permissão de escrita da credencial",
  };
}
