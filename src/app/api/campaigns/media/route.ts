import { isOggOpusMono } from "@/lib/audio/ogg-opus";
import { randomUUID } from "node:crypto";
import { apiError, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getDb, schema } from "@/lib/db";
import { sniffFaviconMime } from "@/lib/favicon";
import { mismoOrigen } from "@/server/oauth/puerta";
import { enabled } from "@/server/campaigns/service";
import { deleteMediaFile, saveMediaFile } from "@/server/whatsapp/media";

const maxSize = 16 * 1024 * 1024;

export const POST = withAuth(async (session, req: Request) => {
  const org = session.organizationId;
  if (!mismoOrigen(req) || !canUseModule(session, "campaigns", true) || !(await enabled(org)))
    return apiError(403, "forbidden", "Sem acesso às campanhas.");
  const fileName = new URL(req.url).searchParams.get("name")?.split(/[\\/]/).pop()?.trim().slice(0, 160);
  if (!fileName || !req.body) return apiError(422, "invalid", "Selecione um arquivo.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxSize) {
      await reader.cancel();
      return apiError(413, "too_large", "O limite por arquivo é de 16 MB.");
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks, size);
  const audio = isOggOpusMono(bytes);
  const mime = audio ? "audio/ogg" : bytes.subarray(0, 5).toString("ascii") === "%PDF-" ? "application/pdf" : sniffFaviconMime(bytes);
  if (!mime || !["audio/ogg", "application/pdf", "image/jpeg", "image/webp", "image/png"].includes(mime))
    return apiError(422, "unsupported", "Escolha um áudio Ogg/Opus mono, um PDF ou uma imagem JPEG, PNG ou WebP.");
  const kind = audio ? "audio" : mime === "application/pdf" ? "document" : "image";
  const name = audio && !fileName.toLowerCase().endsWith(".ogg") ? fileName.slice(0, 155) + ".ogg" : fileName;
  if (kind === "image" && size > 5 * 1024 * 1024)
    return apiError(413, "too_large", "O limite por imagem é de 5 MB.");
  const assetId = randomUUID();
  const storagePath = await saveMediaFile(org, assetId, bytes, mime);
  try {
    await getDb().insert(schema.mediaAsset).values({
      id: assetId, organizationId: org, kind, mimeType: mime, fileSize: size,
      fileName: name, storagePath, fetchStatus: "available", payload: { source: "campaign-upload" },
    });
  } catch (error) {
    await deleteMediaFile(org, assetId);
    throw error;
  }
  return Response.json({ assetId, fileName: name, kind });
});
