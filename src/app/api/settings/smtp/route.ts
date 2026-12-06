import { eq } from "drizzle-orm";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { smtpInput } from "@/lib/smtp";
import { saveSmtpSettings, sendAccountEmail, smtpSettings } from "@/server/mail/smtp";
import { mismoOrigen } from "@/server/oauth/puerta";

const denied = () => apiError(403, "forbidden", "Somente o proprietário pode configurar o SMTP.");
const noStore = { headers: { "Cache-Control": "private, no-store" } };

export const GET = withAuth(async session => {
  if (session.role !== "owner") return denied();
  const settings = await smtpSettings(session.organizationId);
  if (!settings) return Response.json({ settings: null }, noStore);
  const { password, ...fields } = settings;
  return Response.json({ settings: { ...fields, hasPassword: !!password } }, noStore);
});

export const PUT = withAuth(async (session, req: Request) => {
  if (session.role !== "owner" || !mismoOrigen(req)) return denied();
  const parsed = await parseBody(req, smtpInput);
  if (!parsed.ok) return parsed.response;
  if (!await saveSmtpSettings(session.organizationId, parsed.data))
    return apiError(422, "password_required", "Informe a senha do usuário SMTP.");
  return Response.json({ ok: true });
});

export const POST = withAuth(async (session, req: Request) => {
  if (session.role !== "owner" || !mismoOrigen(req)) return denied();
  if (!checkRateLimit(`smtp-test:${session.organizationId}`, { max: 3, windowMs: 60_000 }).allowed)
    return apiError(429, "rate_limit", "Aguarde um minuto antes de testar novamente.");
  const [user] = await getDb().select({ email: schema.user.email, name: schema.user.name })
    .from(schema.user).where(eq(schema.user.id, session.userId));
  if (!user) return denied();

  try {
    if (!await sendAccountEmail({
      org: session.organizationId, kind: "test", to: user.email, name: user.name, url: new URL("/login", getEnv().APP_BASE_URL).href,
    })) return apiError(409, "smtp_inactive", "Ative o SMTP e salve a configuração antes de testar.");
    return Response.json({ accepted: true, email: user.email });
  } catch {
    return apiError(502, "smtp_failed", "O envio falhou. Confira servidor, porta, criptografia, credenciais e remetente.");
  }
});
