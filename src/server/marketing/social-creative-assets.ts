import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { saveMediaFile, deleteMediaFile } from "@/server/whatsapp/media";

export type SocialAsset = {
  id: string;
  name: string;
  kind: "image" | "video";
  url: string;
};
export const assetLimit = 32 * 1024 * 1024;

export function byteRange(header: string, size: number) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  return start <= end ? { start, end } : null;
}

export async function prepareAsset(data: Buffer, video: boolean) {
  if (!data.length || data.length > assetLimit) throw Error();
  if (video) {
    if (
      data.length < 24 ||
      data.toString("ascii", 4, 8) !== "ftyp" ||
      !/^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(data.toString("ascii", 8, 12))
    )
      throw Error();
    return data;
  }
  const img = sharp(data, { limitInputPixels: 24000000 });
  if (!["jpeg", "png", "webp"].includes((await img.metadata()).format))
    throw Error();
  return img
    .rotate()
    .resize({
      width: 2048,
      height: 2048,
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "#fff" })
    .jpeg({ quality: 92 })
    .toBuffer();
}
export async function storeAsset(
  org: string,
  name: string,
  bytes: Buffer,
  video = false,
): Promise<SocialAsset> {
  const id = randomUUID(),
    kind = video ? "video" : "image";
  const u = new URL("/api/marketing/social-assets", getEnv().APP_BASE_URL);
  if (process.env.WORDPANE_LOCAL_SIMULATOR !== "1" && u.protocol !== "https:")
    throw Error();
  u.searchParams.set("id", id);
  const url = u.href;
  const data = await prepareAsset(bytes, video);
  await saveMediaFile(
    org,
    "social-" + id,
    data,
    video ? "video/mp4" : "image/jpeg",
  );
  try {
    await getSql()`insert into marketing_social_asset(id,organization_id,name,url,kind) values(${id},${org},${name},${url},${kind})`;
  } catch (e) {
    await deleteMediaFile(org, "social-" + id).catch(() => {});
    throw e;
  }
  return { id, name, url, kind };
}
