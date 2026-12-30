import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSessionOrNull } from "@/lib/auth/session";
import { BRANDING_DESCRIPTION_MAX_LENGTH, isValidHex, PORTAL_WELCOME_MAX_LENGTH, resolveAccentSet } from "@/lib/branding";
import { CURRENCIES } from "@/lib/money";
import { brandingLockedResponse, getBranding, saveBranding } from "@/server/branding";

export const dynamic = "force-dynamic";

/** GET público: el login necesita la marca antes de autenticarse. */
export async function GET() {
  const session = await getSessionOrNull();
  const branding = await getBranding(session?.organizationId);
  return Response.json({ branding, accentSet: resolveAccentSet(branding.accent) });
}

const putSchema = z.object({
  name: z.string().trim().min(1).max(30),
  description: z.string().trim().max(BRANDING_DESCRIPTION_MAX_LENGTH).optional(),
  portalWelcome: z.string().trim().max(PORTAL_WELCOME_MAX_LENGTH).optional(),
  accent: z.string().refine(isValidHex, "Cor hexadecimal inválida (#rrggbb)"),
  /** La moneda del negocio: la única que el tablero suma. */
  currency: z.enum(CURRENCIES),
});

export const PUT = withAuth(async (session, req: Request) => {
  if (session.role !== "owner") {
    return apiError(403, "forbidden", "Somente o proprietário pode alterar a marca.");
  }
  const body = await parseBody(req, z.union([putSchema, z.object({ currency: z.enum(CURRENCIES) }).strict()]));
  if (!body.ok) return body.response;
  if (!await saveBranding(session.organizationId, body.data)) return brandingLockedResponse();
  return Response.json({ ok: true });
});
