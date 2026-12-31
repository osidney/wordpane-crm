import { publicPdf, type PaymentParams } from "@/server/inter/public";

export async function GET(_req: Request, { params }: { params: Promise<PaymentParams> }) {
  const headers = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
  };
  try {
    const pdf = await publicPdf(await params);
    if (!pdf) return new Response("Boleto indisponível.", { status: 404, headers });
    return new Response(new Uint8Array(pdf), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="boleto-inter.pdf"',
      },
    });
  } catch {
    return new Response("Não foi possível obter o PDF do banco agora. Tente novamente mais tarde.", {
      status: 503,
      headers,
    });
  }
}
