import { z } from "zod";
import { getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { marketingOwner } from "@/server/marketing/access";
import {
  assetLimit,
  byteRange,
  storeAsset,
} from "@/server/marketing/social-creative-assets";
import { mismoOrigen } from "@/server/oauth/puerta";
import { readMediaFile } from "@/server/whatsapp/media";
import { getBrandingContext } from "@/server/branding";
export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  if (!mismoOrigen(req)) return new Response(null, { status: 403 });
  const user = await marketingOwner();
  if (!user) return new Response(null, { status: 403 });
  if (
    !checkRateLimit("social-upload:" + user.organizationId, {
      max: 12,
      windowMs: 60000,
    }).allowed
  )
    return new Response(null, { status: 429 });
  const size = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0 || size > assetLimit)
    return new Response(null, { status: 413 });
  const type = req.headers.get("content-type");
  if (
    !type ||
    !["image/jpeg", "image/png", "image/webp", "video/mp4"].includes(type)
  )
    return new Response(null, { status: 415 });
  try {
    const name =
      new URL(req.url).searchParams.get("name")?.trim().slice(0, 160) ||
      "Publicação";
    const data = Buffer.from(await req.arrayBuffer());
    const asset = await storeAsset(
      user.organizationId,
      name,
      data,
      type === "video/mp4",
    );
    return Response.json(asset);
  } catch {
    return new Response(null, { status: 422 });
  }
}

// Arquivos para publicação nas redes. Só a URL com identificador aleatório dá acesso.
export async function GET(req: Request) {
  const id = z.uuid().safeParse(new URL(req.url).searchParams.get("id"));
  if (!id.success) return new Response(null, { status: 404 });
  const { organizationId: org } = await getBrandingContext();
  if (!org) return new Response(null, { status: 404 });
  const [asset] =
    await getSql()`select kind from marketing_social_asset where organization_id=${org} and id=${id.data}`;
  if (!asset) return new Response(null, { status: 404 });
  const bytes = await readMediaFile(org, "social-" + id.data).catch(() => null);
  if (!bytes) return new Response(null, { status: 404 });
  const headers = new Headers({
    "content-type": asset.kind === "video" ? "video/mp4" : "image/jpeg",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    "cache-control": "public,max-age=3600",
    "accept-ranges": "bytes",
    "x-robots-tag": "noindex",
  });
  const range = req.headers.get("range");
  if (range) {
    const r = byteRange(range, bytes.length);
    if (!r)
      return new Response(null, {
        status: 416,
        headers: { "content-range": "bytes */" + bytes.length },
      });
    headers.set("content-range", `bytes ${r.start}-${r.end}/${bytes.length}`);
    headers.set("content-length", String(r.end - r.start + 1));
    return new Response(new Uint8Array(bytes.subarray(r.start, r.end + 1)), {
      status: 206,
      headers,
    });
  }
  headers.set("content-length", String(bytes.length));
  return new Response(new Uint8Array(bytes), { headers });
}
