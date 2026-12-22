import { z } from "zod";
import { marketingOwner } from "@/server/marketing/access";
import { getSnapshot } from "@/server/marketing/reports";
import { marketingPdf } from "@/server/marketing/pdf";
export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const org = z.uuid().safeParse(key).success
    ? (await marketingOwner())?.organizationId
    : undefined;
  const s = await getSnapshot(key, org);
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
  if (!s)
    return new Response("Este relatório não está disponível.", {
      status: 404,
      headers,
    });
  return new Response(new Uint8Array(await marketingPdf(s)), {
    headers: {
      ...headers,
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="marketing-' + s.end + '.pdf"',
    },
  });
}
