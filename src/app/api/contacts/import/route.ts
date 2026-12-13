import { consentEvidence } from "@/lib/campaign-consent";
import { registerConsents } from "@/server/campaigns/consent";
import { enabled } from "@/server/campaigns/service";
import { canUseModule } from "@/lib/auth/crm-access";
import { mismoOrigen } from "@/server/oauth/puerta";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { IMPORT_MAX_ROWS, prepareImport } from "@/lib/contact-import";
import { importContacts } from "@/server/contacts-import";

export const dynamic = "force-dynamic";

const importSchema = z.object({
  evidence: consentEvidence.optional(),
  contacts: z
    .array(
      z.object({
        name: z.string().max(200),
        phone: z.string().max(40),
      })
    )
    .min(1)
    .max(IMPORT_MAX_ROWS),
  /** El agente no les responde: los atiende el dueño. */
  aiPaused: z.boolean().optional(),
});

/**
 * Importación de contactos en lote (CSV leído en el navegador).
 *
 * El navegador ya validó para enseñar la vista previa, pero aquí se valida
 * otra vez con la MISMA función: lo que llega por la red no es de fiar, y un
 * teléfono sin código de país crearía un contacto que nunca casa con quien
 * escriba después.
 */
export const POST = withAuth(async (session, req: Request) => {
  const body = await parseBody(req, importSchema);
  if (!body.ok) return body.response;

  const { valid, problems } = prepareImport(body.data.contacts);
  if (valid.length === 0) {
    return apiError(
      422,
      "nothing_to_import",
      "Nenhuma linha contém um telefone válido com o código do país."
    );
  }

  const evidence = body.data.evidence;
  if (evidence && (!mismoOrigen(req) || !canUseModule(session,"campaigns",true) || !await enabled(session.organizationId)))
    return apiError(403,"forbidden","É necessário acesso de edição a Campanhas para registrar autorizações.");
  const result = await importContacts(session.organizationId, valid, {
    aiPaused: body.data.aiPaused ?? false,
  });
  const added = evidence ? await registerConsents(session.organizationId, valid.map(c=>c.phone), "CSV · "+evidence.date+" · "+evidence.source) : 0;
  return Response.json({ ...result, added, skipped: problems });
});
