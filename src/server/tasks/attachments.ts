import { extname } from "node:path";
import { taskFileLimit as maxSize, taskBatchLimit, taskBatchError, taskFileError } from "@/lib/task-files";
import { TaskError } from "./model";

export type TaskFile = ReturnType<typeof parseAttachment>;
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

// Limit the stream even when the browser or proxy omits Content-Length.
async function readForm(req: Request, maxRequest: number, limitError: () => TaskError) {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data;") || !req.body)
    throw new TaskError(422, "Selecione um anexo.");
  if (Number(req.headers.get("content-length")) > maxRequest) throw limitError();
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
        throw limitError();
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
  if (!form) throw new TaskError(422, "Confira os anexos e tente novamente.");
  return form;
}

export async function readUpload(req: Request) {
  const form = await readForm(req, maxSize + 16 * 1024, tooLarge);
  const file = form.get("file");
  if (!file || typeof file === "string" || form.getAll("file").length !== 1)
    throw new TaskError(422, "Selecione um único anexo.");
  return parseAttachment(file.name, Buffer.from(await file.arrayBuffer()));
}

// The extra space accommodates the rich-text JSON and the multipart headers.
export async function readTaskFiles(req: Request, withPayload = true) {
  const form = await readForm(req, taskBatchLimit + 1024 * 1024, () => new TaskError(413, taskBatchError));
  const fields = form.getAll("payload");
  if ((withPayload ? fields.length !== 1 || typeof fields[0] !== "string" : fields.length !== 0)
      || Array.from(form.keys()).some(key => key !== "file" && key !== "payload"))
    throw new TaskError(422, "Confira os dados da tarefa.");
  const files = form.getAll("file");
  if (!files.length || !files.every(file => typeof file !== "string"))
    throw new TaskError(422, "Selecione um anexo.");
  const issue = taskFileError(files);
  if (issue) throw new TaskError(files.some(file => file.size > maxSize) || issue === taskBatchError ? 413 : 422, issue);
  const attachments: TaskFile[] = [];
  for (const file of files) {
    attachments.push(parseAttachment(file.name, Buffer.from(await file.arrayBuffer())));
  }
  let payload: unknown;
  if (withPayload) {
    try {
      payload = JSON.parse(String(fields[0]));
    } catch {
      throw new TaskError(422, "Confira os dados da tarefa.");
    }
  }
  return { payload, attachments };
}
