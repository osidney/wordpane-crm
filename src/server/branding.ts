import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import { DEFAULT_BRANDING, normalizeBranding, type Branding } from "@/lib/branding";

/** A marca e a moeda do contrato direto ficam em organization.metadata. */
function parseMetadata(metadata: string | null): Record<string, unknown> {
  if (!metadata) return {};
  try {
    const parsed = JSON.parse(metadata) as unknown;
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function managedBranding(active: boolean, revision: number) {
  // Somente no primeiro provisionamento. Uma liberação posterior é definitiva
  // até nova revisão assinada, mesmo se o contêiner conservar a variável.
  return active || (revision === 0 && process.env.WORDPANE_MANAGED_BRANDING === "1");
}

export async function getBrandingPolicy(tx?: TransactionSql) {
  const sql = tx ?? getSql();
  const [row] = await sql`
    select installation_id, revision, identity is not null as active
    from crm_platform_branding where singleton ${tx ? sql`for update` : sql``}
  `;
  if (!row) throw new Error("Política de marca indisponível.");
  const revision = Number(row.revision);
  return {
    managed: managedBranding(row.active, revision),
    revision,
    installationId: row.installation_id as string | null,
  };
}

/** Para escritas, passe a transação e segure o bloqueio até o commit. */
export async function isBrandingManaged(tx?: TransactionSql): Promise<boolean> {
  return (await getBrandingPolicy(tx)).managed;
}

export function brandingLockedResponse() {
  return Response.json({
    error: {
      code: "branding_managed",
      message: "A identidade visual é gerenciada pela Área de Clientes.",
    },
  }, { status: 403 });
}

/**
 * A instalação tem uma única organização. O login, o portal e o primeiro
 * cadastro precisam da mesma identidade, mesmo antes de existir organização.
 * O seletor só lê descritores de imagem. Os bytes ficam na rota de arquivos.
 */
export async function getBrandingContext(
  organizationId?: string | null
): Promise<{ organizationId: string | null; branding: Branding; managed?: boolean }> {
  const sql = getSql();
  const [row] = await sql`
    select o.id, o.metadata, p.identity::text as identity, p.revision
    from crm_platform_branding p
    left join lateral (
      select id, metadata from organization
      ${organizationId ? sql`where id = ${organizationId}` : sql``}
      limit 1
    ) o on true
    where p.singleton
  `;
  if (!row) throw new Error("Política de marca indisponível.");
  const meta = parseMetadata(row.metadata);
  const local = normalizeBranding((meta.branding as Partial<Branding> | undefined) ?? null);
  const managed = managedBranding(row.identity != null, Number(row.revision));
  if (managed) {
    // A moeda é do cliente e independe de quem gerencia a identidade.
    const identity = normalizeBranding(row.identity ? JSON.parse(row.identity) : DEFAULT_BRANDING);
    return {
      organizationId: row.id,
      managed: true,
      branding: { ...identity, currency: local.currency, managed: true },
    };
  }
  return { organizationId: row.id, branding: local, managed: false };
}

export async function getBranding(
  organizationId?: string | null
): Promise<Branding> {
  return (await getBrandingContext(organizationId)).branding;
}

export async function saveBranding(
  organizationId: string,
  changes: Partial<Branding>,
  writeAsset?: () => Promise<unknown>,
): Promise<boolean> {
  return getSql().begin(async tx => {
    const currencyOnly = !writeAsset && Object.keys(changes).length === 1 && changes.currency;
    if (!currencyOnly && await isBrandingManaged(tx)) return false;
    const [row] = await tx`select metadata from organization where id = ${organizationId} for update`;
    if (!row) return false;
    await writeAsset?.();
    const meta = parseMetadata(row.metadata);
    const current = normalizeBranding((meta.branding as Partial<Branding> | undefined) ?? null);
    meta.branding = normalizeBranding({ ...current, ...changes });
    await tx`update organization set metadata = ${JSON.stringify(meta)} where id = ${organizationId}`;
    return true;
  });
}
