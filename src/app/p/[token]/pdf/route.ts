import { getPublicDocument } from "@/server/proposals/service";
import { generateProposalPdf } from "@/server/proposals/pdf";
export const dynamic = "force-dynamic";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const doc = await getPublicDocument((await params).token);
  if (!doc) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await generateProposalPdf(doc)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="proposta-${doc.id.slice(0, 8)}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}
