import sharp from "sharp";

// Store only reduced previews, never the originals. The route checks access first.
const limit = 16 * 1024 * 1024;
const cache = new Map<string, { bytes: Buffer; until: number }>();
const pending = new Map<string, Promise<Buffer | null>>();
let used = 0;
let active = 0;
const waiting: (() => void)[] = [];

export async function reduceImage(input: Buffer) {
  // Only raster inputs, regardless of the claimed MIME. Preserve animated media.
  if (!(input[0] === 255 && input[1] === 216) &&
      input.toString("hex",0,8) !== "89504e470d0a1a0a" &&
      !(input.toString("ascii",0,4)==="RIFF" && input.toString("ascii",8,12)==="WEBP")) return null;
  const image = sharp(input,{limitInputPixels: 32_000_000});
  const meta = await image.metadata();
  if ((meta.pages ?? 1)>1 || (meta.width<=576 && meta.height<=576 && input.length<64000)) return null;
  const bytes = await image.rotate().resize(576,576,{fit:"inside",withoutEnlargement:true})
    .webp({quality:78,effort:2}).toBuffer();
  return bytes.length<input.length ? bytes : null;
}

export function thumbnail(key: string, read: () => Promise<Buffer | null>): Promise<Buffer | null> {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    if (hit.until>Date.now()) {
      cache.set(key,hit);
      return Promise.resolve(hit.bytes);
    }
    used -= hit.bytes.length;
  }
  const current = pending.get(key);
  if (current) return current;
  if (waiting.length>=32) return Promise.resolve(null);
  const job = (async () => {
    if (active>=2) await new Promise<void>(resolve=>waiting.push(resolve));
    else active++;
    try {
      const original = await read();
      const bytes = original && await reduceImage(original);
      if (!bytes || bytes.length>limit) return null;
      for (const [id,entry] of cache) {
        if (used+bytes.length<=limit && cache.size<500) break;
        used-=entry.bytes.length;
        cache.delete(id);
      }
      cache.set(key,{bytes,until:Date.now()+900_000});
      used+=bytes.length;
      return bytes;
    } catch {
      return null;
    } finally {
      const next=waiting.shift();
      if(next) next();
      else active--;
    }
  })().finally(()=>pending.delete(key));
  pending.set(key,job);
  return job;
}
