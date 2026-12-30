import { randomUUID } from "node:crypto";
import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { checkRateLimit } from "@/lib/rate-limit";
import { emailMarketingEnabled } from "@/server/email-marketing/module";
import { marketingPermissions } from "@/server/email-marketing/access";
import { mismoOrigen } from "@/server/oauth/puerta";
import { getBrandingContext } from "@/server/branding";
import { prepareAsset } from "@/server/marketing/social-creative-assets";
import { readMediaFile, saveMediaFile } from "@/server/whatsapp/media";

export const dynamic = "force-dynamic";
const storageKey = (id: string) => "email-campaign-" + id;
const limit = 5 * 1024 * 1024;

export const PUT = withAuth(async (session, req: Request) => {
  const { create, edit } = marketingPermissions(session);
  if (!mismoOrigen(req) || !(create || edit) || !(await emailMarketingEnabled(session.organizationId)))
    return apiError(403, "permission", "Você não pode enviar imagens de campanha.");
  const org = session.organizationId;
  if (!checkRateLimit("email-art:" + org, { max: 16, windowMs: 60000 }).allowed)
    return apiError(429, "limit", "Aguarde um minuto antes de enviar outra imagem.");
  const size = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0 || size > limit)
    return apiError(413, "size", "Selecione uma imagem de até 5 MB.");
  if (!["image/jpeg", "image/webp", "image/png"].includes(req.headers.get("content-type") || ""))
    return apiError(415, "mime", "Use uma imagem JPEG, PNG ou WebP.");
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length !== size) return apiError(422, "size", "A imagem está incompleta.");
  // Verifica o formato real, redimensiona, remove metadados e recodifica como JPEG.
  const image = await prepareAsset(bytes, false).catch(() => null);
  if (!image) return apiError(422, "image", "A imagem é inválida ou excede 24 megapixels.");
  const id = randomUUID();
  await saveMediaFile(org, storageKey(id), image, "image/jpeg");
  return Response.json(
    { src: "/api/email-marketing/assets?id=" + id },
    { headers: { "Cache-Control": "no-store" } },
  );
});

// Apenas artes criadas pela rota acima. Nunca aceitar um nome de arquivo ou
// uma chave do armazenamento vinda de um destinatário.
export async function GET(req: Request) {
  const parsed = z.uuid().safeParse(new URL(req.url).searchParams.get("id"));
  if (!parsed.success) return new Response(null, { status: 404 });
  const { organizationId: org } = await getBrandingContext();
  if (!org) return new Response(null, { status: 404 });
  const image = await readMediaFile(org, storageKey(parsed.data)).catch(() => null);
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image), {
    headers: {
      "content-type": "image/jpeg",
      "content-length": String(image.length),
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
      "cache-control": "public,max-age=86400",
      "x-robots-tag": "noindex, nofollow",
      "referrer-policy": "no-referrer",
    },
  });
}
