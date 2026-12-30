import { z } from "zod";
import { visitShopLink } from "@/server/shop-orders/shares";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const headers = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  };
  const preview =
    /bot|facebookexternalhit|whatsapp\/|preview|crawler|spider|scanner|headless/i.test(
      request.headers.get("user-agent") ?? "",
    ) ||
    /prefetch|preview/i.test(
      (request.headers.get("purpose") ?? "") +
        (request.headers.get("sec-purpose") ?? ""),
    );
  const url = z.uuid().safeParse(key).success
    ? await visitShopLink(key, request.method === "GET" && !preview)
    : null;
  return url
    ? new Response(null, {
        status: 302,
        headers: { ...headers, Location: new URL(url).href },
      })
    : new Response(
        "Este produto não está mais disponível. Peça um novo link à loja.",
        {
          status: 404,
          headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
        },
      );
}
