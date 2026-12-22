import { randomUUID } from "node:crypto";
import { getDb, schema } from "@/lib/db";
import { prepareAsset } from "@/server/marketing/social-creative-assets";
import { saveMediaFile, deleteMediaFile } from "@/server/whatsapp/media";

export const limit = 16 * 1024 * 1024;
export async function prepareInstagramFile(rawName: string, bytes: Buffer) {
  const name = rawName
    .split(/[\\/]/)
    .pop()
    ?.replace(/[\p{C}]/gu, "")
    .trim();
  if (!name || name.length > 140 || bytes.length < 8 || bytes.length > limit)
    throw Error();
  const ext = name.toLowerCase().split(".").pop();
  let mime: string;
  let kind: "document" | "image" | "audio" | "video" = "document";
  const head = bytes.toString("hex", 0, 8);
  if (ext === "pdf" && head.startsWith("255044462d")) mime = "application/pdf";
  else if (ext === "doc" && head === "d0cf11e0a1b11ae1")
    mime = "application/msword";
  else if (ext === "zip" && head.startsWith("504b0304"))
    mime = "application/zip";
  else if (
    ext === "docx" &&
    head.startsWith("504b0304") &&
    bytes.includes("word/document.xml")
  )
    mime =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  else if (
    ext === "mp3" &&
    (head.startsWith("494433") || /^ff[ef][ab23]/.test(head))
  ) {
    mime = "audio/mpeg";
    kind = "audio";
  } else if (ext === "mp4") {
    bytes = await prepareAsset(bytes, true);
    mime = "video/mp4";
    kind = "video";
  } else if (ext && ["png", "jpg", "jpeg", "webp"].includes(ext)) {
    bytes = await prepareAsset(bytes, false);
    mime = "image/jpeg";
    kind = "image";
  } else throw Error();
  return {
    kind,
    mime,
    bytes,
    name: kind === "image" ? name.replace(/\.[^.]+$/, ".jpg") : name,
  };
}
export async function storeInstagramFile(
  org: string,
  f: Awaited<ReturnType<typeof prepareInstagramFile>>,
) {
  const id = randomUUID();
  const storagePath = await saveMediaFile(org, id, f.bytes, f.mime);
  try {
    await getDb()
      .insert(schema.mediaAsset)
      .values({
        id,
        organizationId: org,
        kind: f.kind,
        mimeType: f.mime,
        fileSize: f.bytes.length,
        fileName: f.name,
        storagePath,
        fetchStatus: "available",
        payload: { source: "instagram-library" },
      });
  } catch (e) {
    await deleteMediaFile(org, id).catch(() => {});
    throw e;
  }
  return { id, name: f.name, kind: f.kind, mime: f.mime };
}
