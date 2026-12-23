import {maxChanged,validChatId} from "@/lib/inbox-refresh";
import { apiError } from "@/lib/api";
import { estaEsperando, minutosDeEspera } from "@/lib/esperando";
import { conSesion } from "@/server/http/compartido";
import { listConversations } from "@/server/inbox/queries";
import { withPins } from "@/server/inbox/pins";

/**
 * `?filter=esperando` (077): solo las que esperan a una persona, de la que más
 * lleva a la que menos, con los minutos de espera al momento de responder. Es
 * la misma regla que la pestaña «Esperando» de la Bandeja.
 */
export const GET = conSesion(async (session, req: Request) => {
  const url = new URL(req.url);
  const sinceParam = url.searchParams.get("since");
  const since = sinceParam ? new Date(sinceParam) : undefined;
  const filter = url.searchParams.get("filter");
  if (filter !== null && filter !== "esperando") {
    return apiError(422, "filtro_desconocido", "O único filtro disponível é «esperando».");
  }
  const ahora = new Date();
  const postponedFor = !("capabilities" in session) && !filter && url.searchParams.get("include") === "adiadas"
    ? session.userId
    : undefined;
  const ids = !("capabilities" in session) ? url.searchParams.get("ids")?.split(",") : undefined;
  if(ids && (ids.length>maxChanged || !ids.every(validChatId)))return apiError(422,"ids","Seleção de conversas inválida.");
  const todas = await listConversations(
    session.organizationId,
    since && !Number.isNaN(since.getTime()) ? since : undefined,
    ahora,
    postponedFor,
    session,
    ids,
  );
  const conversations =
    filter !== "esperando"
      ? todas
      : todas
          .filter((c) => estaEsperando(c, ahora.getTime()))
          .sort((a, b) => Date.parse(a.espera!.desde) - Date.parse(b.espera!.desde))
          .map((c) => ({ ...c, minutosEsperando: minutosDeEspera(c.espera!.desde, ahora.getTime()) }));
  // 070 — Los fijados son de una persona del equipo. La sesión de la API v1
  // (trae `capabilities`) no es una persona: su lista no los lleva.
  if ("capabilities" in session) return Response.json({ conversations });
  const care = url.searchParams.get("care")==="1"
    ? await import("@/server/inbox/care").then(({inboxCare})=>inboxCare(session.organizationId,conversations)).catch(()=>{console.warn("[caixa] Identificação de agentes indisponível");return undefined;}) : undefined;
  return Response.json({
    care,
    conversations: await withPins(conversations, session.organizationId, session.userId),
  });
});
