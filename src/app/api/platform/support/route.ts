import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { acceptSupport } from "@/server/platform-support";

export async function POST(req: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const length = Number(req.headers.get("content-length"));
    if (!(length > 0 && length <= 4096)) throw Error();
    const body = await req.text();
    if (body.length > 4096) throw Error();
    const result = await acceptSupport(getSql(), getEnv().BETTER_AUTH_SECRET, body);
    return new Response(result, { headers });
  } catch {
    return new Response(null, { status: 403, headers });
  }
}
