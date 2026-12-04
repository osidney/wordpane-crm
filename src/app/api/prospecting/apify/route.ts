import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { mismoOrigen } from "@/server/oauth/puerta";
import { prospectingEnabled } from "@/server/prospecting/access";
import {
  apifyOverview,
  searchHistory,
  configInput,
  createSearch,
  ProspectError,
  saveApify,
  stopRecurring,
} from "@/server/prospecting/apify";
import { searchSpec } from "@/server/prospecting/apify-actors";

const unavailable = () =>
  apiError(404, "module", "Ative o módulo de prospecção.");
export const GET = withAuth(async (s, req: Request) => {
  if (!(await prospectingEnabled(s.organizationId))) return unavailable();
  const params = new URL(req.url).searchParams;
  if (params.has("historyPage")) {
    const input = z
      .object({
        historyPage: z.coerce.number().int().min(1).max(100000),
        term: z.string().trim().max(160).default(""),
      })
      .safeParse(Object.fromEntries(params));
    if (!input.success)
      return apiError(422, "history", "Confira o filtro do histórico.");
    return Response.json(
      await searchHistory(
        s.organizationId,
        input.data.term,
        input.data.historyPage,
      ),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  return Response.json(await apifyOverview(s.organizationId), {
    headers: { "Cache-Control": "private, no-store" },
  });
});
const input = z.discriminatedUnion("op", [
  configInput.extend({ op: z.literal("settings") }),
  searchSpec.extend({ op: z.literal("search") }),
  z.object({ op: z.literal("stop"), id: z.uuid() }),
]);
export const POST = withAuth(async (s, req: Request) => {
  if (!mismoOrigen(req) || req.headers.get("sec-fetch-site") === "cross-site")
    return apiError(403, "origin", "Origem inválida.");
  if (!(await prospectingEnabled(s.organizationId))) return unavailable();
  const p = await parseBody(req, input);
  if (!p.ok) return p.response;
  const d = p.data;
  try {
    if (d.op === "settings") {
      if (!canConfigure(s.role))
        return apiError(
          403,
          "permission",
          "Somente administradores podem alterar esta configuração.",
        );
      await saveApify(s.organizationId, d);
    } else if (d.op === "search") {
      const id = await createSearch(s.organizationId, s.userId, d);
      return Response.json({ id }, { status: 202 });
    } else await stopRecurring(s.organizationId, d.id);
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof ProspectError)
      return apiError(e.status, "prospecting", e.message);
    throw e;
  }
});
