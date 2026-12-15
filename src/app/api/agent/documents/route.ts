import { withAuth, apiError } from "@/lib/api";
import { checkRateLimit } from "@/lib/rate-limit";
import { pdfLimit } from "@/lib/agent-document";
import { storeDocument } from "@/server/ai/team-document";

export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Somente o proprietário pode anexar documentos aos agentes.",
    );
  if (
    !checkRateLimit("agent-document:" + s.organizationId, {
      max: 15,
      windowMs: 60000,
    }).allowed
  )
    return apiError(
      429,
      "rate",
      "Aguarde um minuto para anexar outro documento.",
    );
  const invalid = () =>
    apiError(422, "invalid", "Escolha um PDF de até 5 MB com um nome simples.");
  if (
    req.headers.get("content-type") !== "application/pdf" ||
    !req.body ||
    Number(req.headers.get("content-length")) > pdfLimit
  )
    return invalid();
  const stream = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > pdfLimit) {
      await stream.cancel();
      return invalid();
    }
    chunks.push(value);
  }
  const name = new URL(req.url).searchParams.get("name") ?? "";
  const doc = await storeDocument(
    s.organizationId,
    Buffer.concat(chunks),
    name,
  );
  return doc ? Response.json(doc) : invalid();
});
