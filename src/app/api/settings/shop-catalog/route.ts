import { after } from "next/server";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { mismoOrigen } from "@/server/oauth/puerta";
import {
  canManageCatalog, catalogSettingsInput, listCatalogSettings, saveCatalogSettings,
} from "@/server/shop-orders/catalog-settings";
import { claimCatalogSync, runCatalogSync } from "@/server/shop-orders/catalog-sync";
import { ShopSyncError } from "@/server/shop-orders/http";
import { shopOrdersEnabled } from "@/server/shop-orders/service";

async function denied(actor: SessionContext, request: Request) {
  if (!canManageCatalog(actor) || (request.method !== "GET" && !mismoOrigen(request)))
    return apiError(403, "forbidden", "Você não pode configurar os catálogos.");
  if (!await shopOrdersEnabled(actor.organizationId))
    return apiError(404, "not_found", "Módulo desativado.");
}

async function settings(orgId: string) {
  return Response.json({ connections: await listCatalogSettings(orgId) }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

async function refresh(orgId: string, connectionId: string) {
  const job = await claimCatalogSync({ orgId, connectionId });
  if (!job) return false;
  after(() => runCatalogSync(job));
  return true;
}

export const GET = withAuth(async (actor, request: Request) => {
  const error = await denied(actor, request);
  return error ?? settings(actor.organizationId);
});

export const PATCH = withAuth(async (actor, request: Request) => {
  const error = await denied(actor, request);
  if (error) return error;
  const input = await parseBody(request, catalogSettingsInput);
  if (!input.ok) return input.response;
  if (input.data.aiEnabled !== undefined && !canUseModule(actor, "agent", true))
    return apiError(403, "forbidden", "Seu perfil não pode configurar o agente.");
  const orgId = actor.organizationId;
  try {
    const result = await saveCatalogSettings(orgId, input.data);
    if (!result) return apiError(404, "not_found", "Conexão indisponível para catálogo.");
    if (result.refresh) await refresh(orgId, input.data.connectionId);
    return settings(orgId);
  } catch (e) {
    if (e instanceof ShopSyncError) return apiError(422, "invalid_settings", e.message);
    return apiError(500, "save_failed", "Não foi possível salvar a configuração do catálogo.");
  }
});

export const POST = withAuth(async (actor, request: Request) => {
  const error = await denied(actor, request);
  if (error) return error;
  const input = await parseBody(request, z.strictObject({ connectionId: z.uuid() }));
  if (!input.ok) return input.response;
  if (!await refresh(actor.organizationId, input.data.connectionId))
    return apiError(409, "sync_unavailable", "Catálogo inativo ou em sincronização.");
  return settings(actor.organizationId);
});
