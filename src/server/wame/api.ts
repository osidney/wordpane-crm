import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { checkRateLimit } from "@/lib/rate-limit";
import { getEnv } from "@/lib/env";
import { WAME_CHANNELS } from "@/lib/wame";
import { inspectWameInstance, wameKey } from "./instance";
import {
  addWameInstance, getWamePrivateConfig, listWameInstances, refreshWameInstance,
  removeWameInstance, setWameChannels, wameEnabled,
} from "./settings";

const byId = z.object({ id: z.uuid() }).strict();
const selection = byId.extend({ channels: z.array(z.enum(WAME_CHANNELS)).max(4) });
const creation = z.object({
  name: z.string().trim().min(1).max(60),
  key: wameKey.min(8),
}).strict();

const unavailable = () => apiError(404, "not_found", "Instância WAME indisponível.");
const badInput = () => apiError(422, "invalid_body", "Confira o nome, a chave e os canais selecionados.");
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
const summary = async (org: string) => json({ instances: await listWameInstances(org) });

export function wameHandler(action: "list" | "add" | "check" | "webhook" | "select" | "remove") {
  return withAuth(async (session, req: Request) => {
    if (!wameEnabled()) return unavailable();
    if (!canConfigure(session.role)) return apiError(403, "forbidden", "Apenas administradores podem configurar a WAME.");
    const org = session.organizationId;
    try {
      if (action === "list") return await summary(org);
      if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
        return badInput();
      if (req.headers.get("sec-fetch-site") && req.headers.get("sec-fetch-site") !== "same-origin")
        return apiError(403, "origin", "A solicitação deve partir deste CRM.");
      if (["add","check","webhook"].includes(action) &&
        !checkRateLimit(`wame:${action}:${org}:${session.userId}`, { max: 10, windowMs: 60000 }).allowed)
        return apiError(429, "rate_limited", "Aguarde um minuto para tentar novamente.");
      if (action === "select") {
        const input = await parseBody(req, selection);
        if (!input.ok) return badInput();
        if (!await setWameChannels(org, input.data.id, input.data.channels))
          return apiError(409, "unavailable", "A instância está bloqueada ou indisponível. Verifique a conexão.");
      } else if (action === "add") {
        const input = await parseBody(req, creation);
        if (!input.ok) return badInput();
        const { name, key } = input.data;
        if (name.includes(key)) return badInput();
        const result = await inspectWameInstance(key);
        if (!result.ok) return providerError(result.reason);
        if (!await addWameInstance(org, name, key, result))
          return apiError(409, "linked", "Esta chave já está vinculada. Verifique as instâncias cadastradas.");
      } else {
        const input = await parseBody(req, byId);
        if (!input.ok) return badInput();
        const { id } = input.data;
        if (action === "remove") {
          if (!await removeWameInstance(org, id)) return unavailable();
        } else {
          const config = await getWamePrivateConfig(org, id);
          if (!config) return unavailable();
          if (action === "webhook") {
            const base = getEnv().APP_BASE_URL.replace(/\/$/, "");
            return json({ url: `${base}/api/webhooks/wame/${config.token}` });
          }
          const result = await inspectWameInstance(config.key);
          if (!result.ok) return providerError(result.reason);
          if (!await refreshWameInstance(org, id, result)) return unavailable();
        }
      }
      return await summary(org);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "23505")
        return apiError(409, "duplicate", "Já existe uma conexão WAME com esse nome ou chave.");
      return apiError(500, "wame_failed", "Não foi possível concluir a operação da WAME.");
    }
  });
}

function providerError(reason: string) {
  if (reason === "credentials") return apiError(422, reason, "A WAME recusou a chave. Confira os dados da instância.");
  if (reason === "rate_limited") return apiError(429, reason, "Limite de consultas atingido na WAME. Tente mais tarde.");
  return apiError(503, reason, "Não foi possível consultar a instância na WAME. Tente novamente.");
}
