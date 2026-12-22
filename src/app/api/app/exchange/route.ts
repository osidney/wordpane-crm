import { getAuth } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { apiError, parseBody } from "@/lib/api";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { exchange, supportedOrigin } from "@/server/auth/native-grants";

export async function POST(req: Request) {
  const origin = new URL(getEnv().APP_BASE_URL).origin;
  const from = req.headers.get("origin");
  if (!supportedOrigin(origin) || (from !== null && from !== origin) ||
      req.headers.has("cookie") || req.headers.has("sec-fetch-site"))
    return apiError(403, "origin", "Conecte pelo aplicativo.");
  if (!checkRateLimit("native-exchange:" + clientIp(req.headers), { max: 30, windowMs: 60_000 }).allowed)
    return apiError(429, "rate", "Aguarde um minuto antes de tentar novamente.");
  if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
    return apiError(415, "format", "Envie os dados em JSON.");
  const parsed = await parseBody(req, exchange);
  if (!parsed.ok) return parsed.response;
  const result = await getAuth().api.exchangeNative({
    asResponse: true, body: parsed.data, headers: req.headers,
  });
  result.headers.set("Cache-Control", "no-store");
  return result;
}
