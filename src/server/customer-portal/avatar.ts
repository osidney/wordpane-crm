import sharp from "sharp";
import { cache } from "react";
import { getSql } from "@/lib/db";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import type { PortalMember } from "./access";

export async function normalizeAvatar(file: File) {
  if (!file.size || file.size > 800 * 1024) return null;
  const formats: Record<string, string> = {
    "image/jpeg": "jpeg",
    "image/png": "png",
    "image/webp": "webp",
  };
  if (!Object.hasOwn(formats, file.type)) return null;
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 16000000,
      failOn: "warning",
    });
    const meta = await image.metadata();
    if (
      meta.format !== formats[file.type] ||
      (meta.pages ?? 1) !== 1 ||
      meta.width < 32 ||
      meta.height < 32
    )
      return null;
    const webp = await image
      .rotate()
      .resize(400, 400, { fit: "cover", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    return webp.toString("base64");
  } catch {
    return null;
  }
}

const lookup = cache(async (org: string, id: string, contact: string) => {
  const [profile] = await getSql()<
    { picture: EncryptedValue | null; linked: string | null }[]
  >`
 select m.avatar_encrypted as picture, (
 select t.channel from conversation t
 join contact c on c.id=t.contact_id and c.organization_id=t.organization_id and c.channel=t.channel
 where t.organization_id=m.organization_id and t.contact_id=m.contact_id and not t.is_test
 and c.archived_at is null and m.role='manager'
 and exists(select 1 from message msg where msg.organization_id=t.organization_id and msg.conversation_id=t.id and msg.direction='in')
 limit 1) as linked
 from customer_portal_member m where m.organization_id=${org} and m.id=${id} and m.contact_id=${contact} and m.active`;
  return {
    custom: profile?.picture
      ? "data:image/webp;base64," + decryptSecret(profile.picture)
      : null,
    linked: profile?.linked ?? null,
  };
});
export function portalPicture(m: PortalMember) {
  return lookup(m.org, m.id, m.contactId);
}
