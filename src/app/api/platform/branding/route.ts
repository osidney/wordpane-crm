import { getEnv } from "@/lib/env";
import { brandingRequest, syncPlatformBranding, type BrandingReply } from "@/server/platform-branding";
import { openEnvelope, seal } from "@/server/platform-envelope";

export async function POST(req: Request) {
  const secret = getEnv().BETTER_AUTH_SECRET;
  const length = Number(req.headers.get("content-length"));
  if (!Number.isInteger(length) || length <= 0 || length > 1_048_576) {
    return new Response(null, { status: 403 });
  }
  let payload: unknown;
  let nonce: string;
  try {
    const body = await req.text();
    if (body.length !== length || !/^[A-Za-z0-9_-]+$/.test(body)) throw new Error();
    payload = openEnvelope(secret, "branding:request:v1", body);
    const request = brandingRequest.parse(payload);
    if (Math.abs(Date.now() - request.issued) > 60_000) throw new Error();
    nonce = request.nonce;
  } catch {
    return new Response(null, { status: 403 });
  }

  let result: BrandingReply;
  try {
    result = await syncPlatformBranding(payload);
  } catch {
    result = { status: "error", revision: 0 };
  }
  return new Response(seal(secret, "branding:reply:v1:" + nonce, result), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
