import { apiError, withAuth } from "@/lib/api";
import { BUSQUEDA_MAX_CARACTERES, BUSQUEDA_MIN_CARACTERES } from "@/lib/busqueda-mensajes";
import { buscarMensajes } from "@/server/inbox/buscar-mensajes";

export const dynamic = "force-dynamic";

/**
 * 079 — Buscar dentro de los mensajes de la Bandeja: `?q=` (mín. 3 caracteres).
 * Mismos permisos que la lista: la organización de la sesión, nada más.
 */
export const GET = withAuth(async (session, req: Request) => {
  const params = new URL(req.url).searchParams;
  const q = (params.get("q") ?? "").trim();
  const scope = params.get("scope");
  if (q.length < BUSQUEDA_MIN_CARACTERES) {
    return apiError(400, "consulta_corta", `Digite pelo menos ${BUSQUEDA_MIN_CARACTERES} caracteres.`);
  }
  if (q.length > BUSQUEDA_MAX_CARACTERES) {
    return apiError(400, "consulta_larga", "O texto da busca é muito longo.");
  }
  return Response.json({ resultados: await buscarMensajes(session.organizationId, q, undefined, session,
    scope === "groups" || scope === "individual" ? scope : undefined) });
});
