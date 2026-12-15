import { measured } from "@/server/ai/meter";
import { withAuth, apiError } from "@/lib/api";
import { readPage } from "@/server/ai/source-page";
import { pdfSource } from "@/server/ai/source-pdf";
import { documentText } from "@/server/ai/team-media";
import { checkRateLimit } from "@/lib/rate-limit";

export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Apenas o proprietário pode importar fontes.",
    );
  if (
    !checkRateLimit("agent-source:" + s.organizationId, {
      max: 10,
      windowMs: 60000,
    }).allowed
  )
    return apiError(429, "rate", "Aguarde um minuto.");
  try {
    const kind = new URL(req.url).searchParams.get("kind");
    const size = Number(req.headers.get("content-length"));
    if (!size || size > 5000000) throw Error();
    const data = Buffer.from(await req.arrayBuffer());
    if (data.length !== size) throw Error();
    const pdf = kind === "pdf" ? await measured({kind:"ocr",org:s.organizationId,provider:"local",model:"PDF/Tesseract"},()=>pdfSource(data)) : undefined;
    const text =
      pdf?.text ??
      (kind === "site"
        ? await readPage(data.toString())
        : await documentText(kind, data));
    if (!text || text.includes("\0")) throw Error();
    const truncated = !!pdf?.truncated || text.length > 30000;
    const ocr = pdf?.ocr ?? [];
    return Response.json(
      {
        body: text.slice(0, 30000),
        truncated,
        ocr,
        review: truncated || ocr.some((p) => p.confidence < 80),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return apiError(
      422,
      "source",
      "Não foi possível ler a fonte. Confira a página HTTPS ou o arquivo de até 5 MB. Em PDFs digitalizados, use páginas legíveis em grupos de até 12.",
    );
  }
});
