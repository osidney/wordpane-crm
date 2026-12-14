import { execFile } from "node:child_process";
import { ensureAssetAvailable, leerAdjunto } from "@/server/whatsapp/media";
import { getSql } from "@/lib/db";
import type { Agent } from "@/lib/agent-team";
function extract(command: string, args: string[], input: Buffer) {
  return new Promise<string>((resolve, reject) => {
    const child = execFile(
      command,
      args,
      {
        timeout: 8000,
        maxBuffer: 2000000,
        encoding: "utf8",
        env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH },
      },
      (error, out) => (error ? reject(error) : resolve(out)),
    );
    child.stdin?.on("error", reject);
    child.stdin?.end(input);
  });
}

export async function documentText(kind: string | null, data: Buffer) {
  let text = "";
  if (data.length > 5000000) return "";
  else if (kind === "pdf")
    text = await extract("pdftotext", ["-l", "60", "-", "-"], data);
  else if (kind === "docx")
    text = (
      await extract("bsdtar", ["-xOf", "-", "word/document.xml"], data)
    ).replace(/<[^>]+>/g, " ");
  else if (kind === "txt") text = data.toString();

  return text.replace(/\s+/g, " ").trim().slice(0, 30001);
}
export async function attachment(
  org: string,
  id: string,
  mid: string,
  agent: Agent,
) {
  const [row] =
    await getSql()`select a.id,a.kind from message m join media_asset a on a.id=m.media_asset_id and a.organization_id=m.organization_id where m.organization_id=${org} and m.id=${mid} and m.conversation_id=${id} and m.direction='in'`;
  if (
    !row ||
    !agent.permissions.includes(row.kind === "image" ? "images" : "documents")
  )
    return null;
  const asset = await ensureAssetAvailable(org, row.id);
  if (
    !asset ||
    asset.fetchStatus !== "available" ||
    (asset.fileSize ?? 0) > 5000000
  )
    return null;
  const file = await leerAdjunto(org, asset);
  if (!file || file.data.length > 5000000) return null;
  const mime = asset.mimeType?.split(";")[0] ?? "";
  if (row.kind === "image" && /^image\/(png|jpeg|webp)$/.test(mime))
    return {
      image:
        "data:" + mime + ";base64," + Buffer.from(file.data).toString("base64"),
    };
  if (row.kind !== "document") return null;
  const kind =
    mime === "application/pdf"
      ? "pdf"
      : mime ===
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ? "docx"
        : mime === "text/plain"
          ? "txt"
          : null;
  const body = await documentText(kind, Buffer.from(file.data));
  return body ? { body: body.slice(0, 8000) } : null;
}
