import { extname } from "node:path";
import { TaskError } from "./model";

const maxSize = 5 * 1024 * 1024;
const maxRequest = maxSize + 16 * 1024;
const tooLarge = () => new TaskError(413, "O anexo pode ter até 5 MB.");

export function parseAttachment(filename: string, content: Buffer) {
  const name = filename
    .split(/[\\/]/)
    .pop()
    ?.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, "")
    .trim();
  if (!name || name.length > 180 || !content.length)
    throw new TaskError(422, "Confira o nome e o conteúdo do anexo.");
  if (content.length > maxSize) throw tooLarge();
  const ext = extname(name).toLowerCase();
  let mime = "";
  if (ext === ".pdf" && content.subarray(0, 5).toString() === "%PDF-")
    mime = "application/pdf";
  if (
    ext === ".png" &&
    content.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
  )
    mime = "image/png";
  if (
    [".jpeg", ".jpg"].includes(ext) &&
    content.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
  )
    mime = "image/jpeg";
  if (
    ext === ".webp" &&
    content.subarray(0, 4).toString() === "RIFF" &&
    content.subarray(8, 12).toString() === "WEBP"
  )
    mime = "image/webp";
  if (ext === ".txt") {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(content);
      if (!content.some((n) => n < 32 && ![9, 10, 13].includes(n)))
        mime = "text/plain";
    } catch {
      /* Texto binário ou codificação inválida. */
    }
  }
  if (!mime)
    throw new TaskError(
      422,
      "Envie um arquivo PDF, PNG, JPEG, WebP ou TXT válido.",
    );
  return { name, content, mime };
}

export async function readUpload(req: Request) {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data;") || !req.body)
    throw new TaskError(422, "Selecione um anexo.");
  if (Number(req.headers.get("content-length")) > maxRequest) throw tooLarge();
  const stream = req.body.getReader(),
    chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const chunk = await stream.read();
      if (chunk.done) break;
      length += chunk.value.length;
      if (length > maxRequest) {
        await stream.cancel();
        throw tooLarge();
      }
      chunks.push(chunk.value);
    }
  } finally {
    stream.releaseLock();
  }
  const form = await new Response(new Uint8Array(Buffer.concat(chunks)), {
    headers: { "content-type": type },
  })
    .formData()
    .catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string" || form!.getAll("file").length !== 1)
    throw new TaskError(422, "Selecione um único anexo.");
  return parseAttachment(file.name, Buffer.from(await file.arrayBuffer()));
}
