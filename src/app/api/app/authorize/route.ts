import { leerSesion } from "@/lib/auth/leer-sesion";
import { getEnv } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { callback, connection, issueGrant, supportedOrigin, validConsent } from "@/server/auth/native-grants";

const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const reject = () => new Response("Reabra o aplicativo para iniciar uma nova conexão.", { status: 403, headers });

export async function POST(req: Request) {
  const origin = new URL(getEnv().APP_BASE_URL).origin;
  if (!supportedOrigin(origin) || req.headers.get("origin") !== origin ||
      !req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return reject();
  const source = await leerSesion(req.headers);
  if (!source) return reject();
  const data = await req.formData().catch(() => null);
  if (!data) return reject();
  const parsed = connection.safeParse({ state: data.get("state"), challenge: data.get("challenge") });
  const choice = data.get("choice");
  if (!parsed.success || (choice !== "allow" && choice !== "deny") ||
      !validConsent(source.session.id, parsed.data, Number(data.get("expires")), String(data.get("signature")))) return reject();
  if (!checkRateLimit("native-grant:" + source.user.id, { max: 12, windowMs: 60_000 }).allowed) return reject();
  const code = choice === "allow" ? await issueGrant(source.session.id, parsed.data.challenge) : undefined;
  return new Response(null, { status: 303, headers: { ...headers, Location: callback(parsed.data.state, code) } });
}
