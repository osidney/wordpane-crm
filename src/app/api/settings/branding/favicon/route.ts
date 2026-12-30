import { apiError, withAuth } from "@/lib/api";
import {
  FAVICON_ASSET, LOGO_ASSET,
  MAX_FAVICON_BYTES,
  sniffFaviconMime,
} from "@/lib/favicon";
import { brandingLockedResponse, isBrandingManaged, saveBranding } from "@/server/branding";
import { deleteMediaFile, saveMediaFile } from "@/server/whatsapp/media";

export const dynamic = "force-dynamic";

/**
 * Subir el icono de la pestaña. El cuerpo va crudo con su `content-type`, sin
 * multipart: es un archivo suelto y montar un parser de formulario para eso
 * es trabajo que no compra nada.
 */
export const PUT = withAuth(async (session, req: Request) => {
  if (session.role !== "owner") {
    return apiError(403, "forbidden", "Somente o proprietário pode alterar a marca.");
  }

  const key = new URL(req.url).searchParams.get("asset") === "logo" ? "logo" : "favicon";
  if (await isBrandingManaged()) return brandingLockedResponse();
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.byteLength === 0) {
    return apiError(422, "empty", "Nenhum arquivo recebido.");
  }
  if (buf.byteLength > MAX_FAVICON_BYTES) {
    return apiError(
      413,
      "too_large",
      `A imagem pode ter até ${Math.round(MAX_FAVICON_BYTES / 1024)} KB.`
    );
  }

  // El tipo sale de los BYTES, no de lo que declare el cliente: decir
  // `image/png` y mandar un HTML es la forma clásica de colar un documento
  // donde se espera una imagen, y esto se sirve desde el mismo dominio.
  const mime = sniffFaviconMime(buf);
  if (!mime) {
    return apiError(
      422,
      "unsupported",
      "Formato de arquivo incompatível. Use PNG, SVG, ICO, JPEG ou WebP."
    );
  }

  // Marca de tiempo y no un contador: al quitar el icono no queda dónde
  // recordar por cuál íbamos, así que un contador reiniciaría en 1 y la URL
  // `?v=u1` sería la MISMA que la del logo anterior — el navegador seguiría
  // enseñando el viejo, que es justo lo que este número existe para evitar.
  const version = Date.now();
  const saved = await saveBranding(session.organizationId, {
    [key]: { mime, version },
  }, () => saveMediaFile(session.organizationId, key === "logo" ? LOGO_ASSET : FAVICON_ASSET, buf, mime));
  if (!saved) return brandingLockedResponse();

  return Response.json({ [key]: { mime, version } });
});

/** Quitar el subido y volver al generado de la marca. */
export const DELETE = withAuth(async (session, req: Request) => {
  if (session.role !== "owner") {
    return apiError(403, "forbidden", "Somente o proprietário pode alterar a marca.");
  }

  const key = new URL(req.url).searchParams.get("asset") === "logo" ? "logo" : "favicon";
  if (!await saveBranding(session.organizationId, { [key]: null })) return brandingLockedResponse();
  // El archivo se borra DESPUÉS de que la marca ya no lo referencia: si esto
  // falla, queda un archivo huérfano —inofensivo— en vez de una marca
  // apuntando a algo que ya no está.
  await deleteMediaFile(session.organizationId, key === "logo" ? LOGO_ASSET : FAVICON_ASSET).catch(() => null);

  return Response.json({ [key]: null });
});
