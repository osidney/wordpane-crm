import { z } from "zod";
import { input, InterProblem } from "@/server/inter/access";
import { enqueueWebhook } from "@/server/inter/sync";
const signal = z.object({
  codigoSolicitacao: z.string().regex(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i),
});
export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  try {
    const body = await input(req, 262144);
    const parsed = z
      .array(signal)
      .min(1)
      .max(250)
      .safeParse(Array.isArray(body) ? body : [body]);
    if (!parsed.success) return new Response(null, { status: 400 });
    await enqueueWebhook((await params).key, [
      ...new Set(parsed.data.map((v) => v.codigoSolicitacao.toLowerCase())),
    ]);
    return new Response(null, { status: 200 });
  } catch (e) {
    return new Response(null, { status: e instanceof InterProblem ? e.status : 503 });
  }
}
