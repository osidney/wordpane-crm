import type { Branding } from "@/lib/branding";
import { getSql } from "@/lib/db";
import { FAVICON_ASSET, LOGO_ASSET } from "@/lib/favicon";
import { readMediaFile } from "@/server/whatsapp/media";

/** Os arquivos locais são preservados para uma futura devolução do controle. */
export async function readBrandingAsset(
  organizationId: string | null,
  branding: Branding,
  asset: "logo" | "favicon",
): Promise<Buffer> {
  const image = branding[asset];
  if (!image) throw new Error("Imagem não configurada.");
  if (branding.managed) {
    const sql = getSql();
    const [row] = await sql`
      select ${asset === "logo" ? sql`logo` : sql`favicon`} as bytes
      from crm_platform_branding
      where singleton and revision = ${image.version}
    `;
    if (!Buffer.isBuffer(row?.bytes)) throw new Error("Imagem indisponível.");
    return row.bytes;
  }
  if (!organizationId) throw new Error("Organização indisponível.");
  return readMediaFile(organizationId, asset === "logo" ? LOGO_ASSET : FAVICON_ASSET);
}
