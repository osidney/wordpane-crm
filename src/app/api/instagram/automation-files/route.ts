import { apiError, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { showInstagramAutomations } from "@/server/instagram/automation-store";
import {
  limit,
  prepareInstagramFile,
  storeInstagramFile,
} from "@/server/instagram/library";
import { mismoOrigen } from "@/server/oauth/puerta";

const forbidden = () => apiError(403, "forbidden", "Sem acesso às automações.");
export const GET = withAuth(async (actor, req: Request) => {
  if (!(await showInstagramAutomations(actor))) return forbidden();
  const q = new URL(req.url).searchParams;
  const search = (q.get("q") ?? "").slice(0, 140);
  const chosen = q.get("id") ?? "";
  const files =
    await getSql()`select id,file_name as name,kind,mime_type as mime from media_asset where organization_id=${actor.organizationId}
 and payload->>'source'='instagram-library' and fetch_status='available' and (id=${chosen} or strpos(lower(file_name),lower(${search}))>0)
 order by (id=${chosen}) desc,created_at desc limit 51`;
  return Response.json(
    { files: files.slice(0, 50), more: files.length > 50 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const POST = withAuth(async (actor, req: Request) => {
  if (!mismoOrigen(req) || !(await showInstagramAutomations(actor)))
    return forbidden();
  if (
    !checkRateLimit("ig-library:" + actor.organizationId, {
      max: 20,
      windowMs: 60000,
    }).allowed
  )
    return apiError(429, "busy", "Aguarde um minuto.");
  const reader = req.body?.getReader();
  if (!reader) return apiError(422, "invalid", "Selecione um arquivo.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return apiError(413, "too_large", "Use um arquivo de até 16 MB.");
    }
    chunks.push(value);
  }
  const f = await prepareInstagramFile(
    new URL(req.url).searchParams.get("name") ?? "",
    Buffer.concat(chunks),
  ).catch(() => null);
  if (!f)
    return apiError(
      422,
      "invalid",
      "Confira o formato, o nome e o conteúdo do arquivo.",
    );
  return Response.json(await storeInstagramFile(actor.organizationId, f));
});
