import { createHash } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { BRANDING_DESCRIPTION_MAX_LENGTH, PORTAL_WELCOME_MAX_LENGTH } from "@/lib/branding";
import { getSql } from "@/lib/db";
import { MAX_FAVICON_BYTES, sniffFaviconMime } from "@/lib/favicon";
import { paletteSchema } from "@/lib/workspace-palette";

const text = (max: number) => z.string().trim().max(max).refine(value => !value.includes("\0"));
const image = z.string().max(4 * Math.ceil(MAX_FAVICON_BYTES / 3) + 24).nullable().default(null);
const branding = z.object({
  name: text(30).refine(name => name.length > 0 && name.toLowerCase() !== "vocero"),
  description: text(BRANDING_DESCRIPTION_MAX_LENGTH).default(""),
  portalWelcome: text(PORTAL_WELCOME_MAX_LENGTH).default(""),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).transform(value => value.toLowerCase()),
  palette: paletteSchema.nullable().default(null),
  logo: image,
  favicon: image,
}).strict();

export const brandingRequest = z.object({ nonce: z.string().uuid(), issued: z.number().int() });
const base = brandingRequest.extend({
  installationId: z.string().uuid().transform(id => id.toLowerCase()),
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});
const command = z.discriminatedUnion("action", [
  base.extend({ action: z.literal("apply"), branding }).strict(),
  base.extend({ action: z.literal("release") }).strict(),
]);

async function decodeAsset(data: string | null, version: number) {
  if (data === null) return null;
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
  if (!match?.[1] || !match[2]) throw new Error("Formato inválido.");
  const [, mime, content] = match;
  const bytes = Buffer.from(content, "base64");
  if (!bytes.length || bytes.length > MAX_FAVICON_BYTES || bytes.toString("base64") !== content ||
      sniffFaviconMime(bytes) !== mime) throw new Error("Imagem inválida.");

  const decoder = sharp(bytes, { limitInputPixels: 4_000_000, failOn: "warning" });
  const meta = await decoder.metadata();
  if (meta.format !== mime.slice(6) || (meta.pages ?? 1) !== 1) throw new Error("Imagem incompatível.");
  // Verifica os pixels, além do cabeçalho, antes de trocar a marca vigente.
  await decoder.raw().toBuffer();
  return { descriptor: { mime, version }, bytes };
}

async function prepareBranding(data: z.infer<typeof command>) {
  if (data.action === "release") return { identity: null, logo: null, favicon: null };
  const { logo, favicon, ...fields } = data.branding;
  const primary = await decodeAsset(logo, data.revision);
  const icon = await decodeAsset(favicon, data.revision);
  return {
    identity: JSON.stringify({
      ...fields,
      logo: primary?.descriptor ?? null,
      favicon: icon?.descriptor ?? null,
    }),
    logo: primary?.bytes ?? null,
    favicon: icon?.bytes ?? null,
  };
}

export type BrandingReply = {
  status: "applied" | "released" | "conflict" | "invalid" | "error";
  revision: number;
};

/** Chamado apenas depois de autenticar o envelope da instalação. */
export async function syncPlatformBranding(payload: unknown): Promise<BrandingReply> {
  const result = command.safeParse(payload);
  if (!result.success || Math.abs(Date.now() - result.data.issued) > 60_000) {
    return { status: "invalid", revision: 0 };
  }
  const data = result.data;
  const { installationId, revision, action } = data;
  const hash = createHash("sha256").update(JSON.stringify(
    action === "apply" ? data.branding : null
  )).digest("hex");
  return getSql().begin(async tx => {
    const [row] = await tx`select installation_id, revision, payload_hash
      from crm_platform_branding where singleton for update`;
    if (!row) throw new Error("Política de marca indisponível.");
    const current = Number(row.revision);
    const conflict = { status: "conflict" as const, revision: current };
    if (row.installation_id && row.installation_id !== installationId) return conflict;
    if ((await tx`select id from organization limit 2`).length > 1) return conflict;

    // A janela de retenção cobre inclusive o desvio de relógio aceito.
    await tx`delete from verification where identifier = 'platform-branding' and expires_at < now()`;
    const [receipt] = await tx`insert into verification (id, identifier, value, expires_at)
      values (${"platform-branding:" + data.nonce.toLowerCase()}, 'platform-branding', 'used', now() + interval '3 minutes')
      on conflict do nothing returning id`;
    if (!receipt || revision < current) return conflict;

    // Um retry legítimo gera outro nonce e deve representar a mesma operação.
    const status = action === "apply" ? "applied" as const : "released" as const;
    if (revision === current) return hash === row.payload_hash ? { status, revision } : conflict;

    const next = await prepareBranding(data).catch(() => null);
    if (!next) return { status: "invalid" as const, revision: current };
    // Na liberação, mantém-se a instalação e a revisão para impedir regressão.
    await tx`update crm_platform_branding set
      installation_id = ${installationId}, revision = ${revision}, payload_hash = ${hash},
      identity = ${next.identity}::text::jsonb, logo = ${next.logo}, favicon = ${next.favicon}
      where singleton`;
    return { status, revision };
  });
}
