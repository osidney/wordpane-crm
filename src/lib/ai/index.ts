import {roleOf,type Role} from "./center"
import {nativeChat} from "./native"
import { BudgetDenied, measured, type UsageContext } from "@/server/ai/meter";
import type { z } from "zod";
import { chatCompletionsUrl } from "@/lib/ai/presets";
import {
  resolveAiProvider,
  type AiProvider,
  type EstadoIa,
} from "@/lib/ai/provider";
import { marcarEstadoPorRespuesta } from "@/server/ai/credentials";

/**
 * Adaptador LLM OpenRouter-compatible — ÚNICA frontera con el proveedor de IA
 * (Constitución II). Regla operativa: la salida del modelo es impredecible;
 * todo consumo pasa por extracción robusta + Zod + reintentos, y un hipo del
 * proveedor jamás propaga excepción (resultado `error` tipado).
 *
 * Con quién habla lo decide `lib/ai/provider.ts`: la fila de Ajustes → IA de
 * la organización, y si no hay, las variables `OPENROUTER_*` del entorno.
 */

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
  image?:string;
};

export type AiFailure =
  | { kind: "credentials" | "model" | "invalid_key" | "credit" | "timeout" | "network" | "empty" | "format" }
  | { kind: "http"; status: number };
export type ChatJsonResult<T> =
  | { ok: true; data: T; raw: string }
  | { ok: false; error: "not_configured" | "provider_error" | "invalid_output"; detail: string; failure: AiFailure };

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 500;

/** El proveedor contestó con un código HTTP de error. */
export class ProviderHttpError extends Error {
  readonly rejectsTemperature: boolean = false;
  constructor(
    readonly status: number,
    body: string
  ) {
    super(`O provedor respondeu com o status ${status}: ${truncate(body)}`);
    this.name = "ProviderHttpError";
    if (status === 400) {
      try {
        const error = JSON.parse(body)?.error;
        this.rejectsTemperature = error?.param === "temperature" &&
          ["unsupported_value", "unsupported_parameter"].includes(error.code);
      } catch { /* Resposta HTTP sem JSON. */ }
    }
  }
}

export async function chatJson<T>(
  schema: z.ZodType<T>,
  messages: ChatMessage[],
  opts?: {
    model?: string;
    judge?: boolean;
    role?: Role;
    usageContext?: UsageContext;
    fallbackModel?:string;
    onModel?:(name:string)=>void;
    temperature?:number;
    onUsage?:(input:number,output:number)=>void;
    timeoutMs?: number;
    /**
     * De quién es la configuración con la que se paga esta llamada. Sin ella
     * solo cuenta el entorno: no hay fila que consultar ni que pausar.
     */
    organizationId?: string;
  }
): Promise<ChatJsonResult<T>> {
  const resolved = await resolveAiProvider(opts?.organizationId,opts?.role??roleOf(opts?.usageContext?.kind,opts?.judge),opts?.usageContext?.agent?.id);
  if (!resolved.ok) {
    return {
      ok: false,
      error: "not_configured",
      detail: detalleNoConfigurado(resolved.estado),
      failure: { kind: resolved.estado.motivo === "sin_configurar" ? "credentials" : resolved.estado.motivo === "sin_saldo" ? "credit" : "invalid_key" },
    };
  }
  const provider = resolved.provider;
  const model = provider.connection?provider.model:
    opts?.model ?? (opts?.judge ? provider.judgeModel : provider.model);
  if (!model?.trim()) {
    return {
      ok: false,
      error: "not_configured",
      failure: { kind: "model" },
      detail: "Configure o modelo em Configurações → IA ou na variável OPENROUTER_MODEL.",
    };
  }

  const usage = opts?.usageContext ?? {kind: opts?.judge ? "evaluation" : "generation"};
  const execution = usage.execution || "call:"+crypto.randomUUID();
  const withoutTemperature = new Set<string>();
  let lastDetail = "";
  let failure: AiFailure = { kind: "network" };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const attemptMessages: ChatMessage[] =
      attempt === 1 || failure.kind !== "format"
        ? messages
        : [
            ...messages,
            {
              role: "system",
              content:
                "STRICT: a resposta anterior não corresponde ao esquema JSON. Responda somente com o objeto JSON solicitado.",
            },
          ];
    const retryOther=attempt===MAX_ATTEMPTS && (failure.kind==="network"||failure.kind==="timeout"||(failure.kind==="http"&&(failure.status===429||failure.status>=500)))
    const current=retryOther && provider.backup ? provider.backup : provider
    const alternative = provider.connection ? undefined : opts?.fallbackModel?.trim();
    const selected = current!==provider?current.model:attempt === MAX_ATTEMPTS && alternative ? alternative : model;
    try {
      opts?.onModel?.(selected)
      const policy = current.connection ? current.rates : usage.agent?.policy;
      const estimate = policy?.inputRate != null && policy.outputRate != null && (current.connection||selected===model) ?
        (attemptMessages.reduce((n,m)=>n+Math.ceil(m.content.length/3)+(m.image?1500:0),0)*policy.inputRate + 1024*policy.outputRate)/1e6 : 0;
      const raw = await measured({
        ...usage,execution,org:opts?.organizationId,
        provider:current.vendor??new URL(current.baseUrl).hostname,model:selected,
        rates:current.rates,kind:opts?.role??usage.kind,
        estimate,tokenRates:current.connection?!!current.rates:selected===model,
      }, record => callProvider(
        current,
        selected,
        attemptMessages,
        opts?.timeoutMs,
        withoutTemperature.has(selected) ? undefined : opts?.temperature,
        (i,o)=>{record(i,o);opts?.onUsage?.(i,o)}
      ));
      const extracted = extractJson(raw);
      if (extracted === null) {
        failure = { kind: "format" };
        lastDetail = `Nenhum JSON encontrado (raw=${truncate(raw)})`;
        continue;
      }
      const parsed = schema.safeParse(extracted);
      if (!parsed.success) {
        failure = { kind: "format" };
        lastDetail = `A resposta não corresponde ao esquema: ${parsed.error.issues
          .map((i) => i.path.join(".") + " " + i.message)
          .join("; ")} (raw=${truncate(raw)})`;
        continue;
      }
      return { ok: true, data: parsed.data, raw };
    } catch (err) {
      if (err instanceof ProviderHttpError && err.rejectsTemperature && opts?.temperature != null) {
        // Omitir só no modelo recusado, dentro das tentativas já previstas.
        withoutTemperature.add(selected);
      }
      if(err instanceof BudgetDenied) return {ok:false,error:"provider_error",failure:{kind:"credit"},detail:err.message};
      lastDetail = err instanceof Error ? err.message : String(err);
      if (err instanceof ProviderHttpError) failure = { kind: "http", status: err.status };
      else if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) failure = { kind: "timeout" };
      else if (err instanceof EmptyProviderResponse) failure = { kind: "empty" };
      else if (err instanceof SyntaxError) failure = { kind: "format" };
      else failure = { kind: "network" };
      /**
       * El estado de la credencial lo dicta QUIEN COBRA, no la UI.
       *
       * Si el proveedor dijo 401 o 402 sobre la llave guardada en Ajustes → IA,
       * la credencial queda pausada y se deja de intentar: reintentar una
       * llave que el proveedor rechaza solo gasta tiempo, y el turno ya está
       * perdido. Un 429 o un 500 NO pausan (ver `estadoSegunRespuesta`), así
       * que ahí sí se reintenta. La llave del entorno no tiene fila que
       * pausar: ahí se reintenta como siempre.
       */
      if (
        err instanceof ProviderHttpError &&
        !current.connection && provider.source === "org" &&
        opts?.organizationId
      ) {
        const pausada = await marcarEstadoPorRespuesta(
          opts.organizationId,
          err.status,
          lastDetail
        ).catch(() => false);
        if (pausada) break;
      }
      if((current.connection||opts?.fallbackModel)&&err instanceof ProviderHttpError&&[401,402,403].includes(err.status))break;
      if (attempt < MAX_ATTEMPTS) {
        await sleep(RETRY_DELAY_MS * attempt);
      }
    }
  }

  return {
    ok: false,
    failure,
    error: failure.kind === "format"
      ? "invalid_output"
      : "provider_error",
    detail: lastDetail,
  };
}

function detalleNoConfigurado(estado: Exclude<EstadoIa, { activa: true }>): string {
  switch (estado.motivo) {
    case "sin_configurar":
      return "Configure o provedor em Configurações → IA ou na variável OPENROUTER_API_TOKEN.";
    case "token_invalido":
      return `A chave de IA (…${estado.last4}) foi pausada porque o provedor a recusou.`;
    case "sin_saldo":
      return `A chave de IA (…${estado.last4}) foi pausada porque a conta está sem saldo.`;
  }
}

class EmptyProviderResponse extends Error {}

export async function callProvider(
  provider: AiProvider,
  model: string,
  messages: ChatMessage[],
  timeoutMs = 60_000, temperature?:number,onUsage?:(input:number,output:number)=>void
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = chatCompletionsUrl(provider.baseUrl);
    if (new URL(url).hostname === "api.openai.com" && model === "gpt-6-luna") {
      temperature = undefined;
    }
    const res = provider.vendor==="anthropic"||provider.vendor==="google"?
    await nativeChat({...provider,vendor:provider.vendor},model,messages,controller.signal,temperature):
    await fetch(url, {
      redirect:"error",
      method: "POST",
      headers: {
        // El token jamás se loguea; solo viaja en este header.
        Authorization: `Bearer ${provider.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model, messages:messages.map(({role,content,image})=>image?{role,content:[{type:"text",text:content},{type:"image_url",image_url:{url:image}}]}:{role,content}), temperature }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ProviderHttpError(res.status, provider.connection?"Revise o modelo, o saldo e a chave.":text);
    }
    const json = (await res.json()) as {
      usage?:{prompt_tokens:number;completion_tokens:number};
      choices?: { message?: { content?: string } }[];
    };
    const u=json.usage;
    if(u && [u.prompt_tokens,u.completion_tokens].every(x=>Number.isSafeInteger(x)&&x>=0&&x<1e9))onUsage?.(u.prompt_tokens,u.completion_tokens);
    const content = json.choices?.[0]?.message?.content;
    if (typeof content !== "string" || content.length === 0) {
      throw new EmptyProviderResponse("O provedor retornou uma resposta vazia.");
    }
    return content;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extracción robusta de JSON de una respuesta de modelo:
 * 1) bloque ```json ... ``` (o ``` ... ```), 2) el texto completo,
 * 3) del primer `{` al último `}`.
 */
export function extractJson(raw: string): unknown | null {
  const candidates: string[] = [];
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) candidates.push(fence[1].trim());
  candidates.push(raw.trim());
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first !== -1 && last > first) {
    candidates.push(raw.slice(first, last + 1));
  }
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      // siguiente candidato
    }
  }
  return null;
}

function truncate(s: string, n = 300): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
