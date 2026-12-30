import { readFile } from "node:fs/promises";
import { join } from "node:path";
import decodeIco from "decode-ico";
import sharp from "sharp";
import { BRAND_ASSETS, isWordPaneName } from "@/lib/brand";
import { faviconInitial, MAX_FAVICON_BYTES, sniffFaviconMime } from "@/lib/favicon";
import { getBranding } from "@/server/branding";
import { readBrandingAsset } from "@/server/branding-assets";

export type ProposalLogo = { name: string; initial: string; accent: string; png?: string; wordmark?: boolean };

export async function logoPng(bytes: Buffer) {
  if (bytes.length > MAX_FAVICON_BYTES) throw Error("Logo muito grande.");
  const mime = sniffFaviconMime(bytes);
  if (!mime) throw Error("Formato de logo inválido.");
  let image;
  if (mime === "image/x-icon") {
    if (bytes.readUInt16LE(4) > 32) throw Error("Ícone com excesso de imagens.");
    const [frame] = decodeIco(bytes).sort((a, b) => b.width * b.height - a.width * a.height);
    if (!frame) throw Error("Ícone vazio.");
    image = frame.type === "png" ? sharp(frame.data, {limitInputPixels: 4_000_000})
      : sharp(Buffer.from(frame.data), {raw: {width: frame.width, height: frame.height, channels: 4}});
  } else {
    image = sharp(bytes, {limitInputPixels: 4_000_000});
  }
  return image.rotate().resize({width: 512, height: 160, fit: "inside", withoutEnlargement: true}).png().toBuffer();
}

export async function proposalLogo(org: string): Promise<ProposalLogo> {
  const brand = await getBranding(org);
  const base = {name: brand.name, initial: faviconInitial(brand.name), accent: brand.accent};
  try {
    const key = brand.managed && brand.logo ? "logo" : "favicon";
    if (brand[key]) {
      const bytes = await readBrandingAsset(org, brand, key);
      return {...base, png: (await logoPng(bytes)).toString("base64")};
    }
    if (isWordPaneName(brand.name)) {
      const bytes = await readFile(join(process.cwd(), "public", BRAND_ASSETS, "logo-light.png"));
      return {...base, png: (await logoPng(bytes)).toString("base64"), wordmark: true};
    }
  } catch {
    // Uma marca removida do volume continua identificada pela inicial e pelo nome.
  }
  return base;
}
