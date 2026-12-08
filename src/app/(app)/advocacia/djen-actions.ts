"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionFeedback } from "@/components/automation/action-form";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { djenFilters, djenImportToken, saveDjenPublication, searchDjen, type DjenFilters } from "@/server/legal/djen";
import { caseRow, LegalError } from "@/server/legal/service";
import { requireVertical } from "@/server/verticals/access";

type DjenRecord = Awaited<ReturnType<typeof searchDjen>>["items"][number] & { token?: string };
export type DjenState = { error?: string; filters?: DjenFilters; total?: number; items?: DjenRecord[] };

export async function findDjen(caseId: string | null, _: DjenState, data: FormData): Promise<DjenState> {
  const actor = await requireVertical("legal");
  const parsed = djenFilters.safeParse({ ...Object.fromEntries(data), page: data.get("page") || "1" });
  if (!parsed.success) {
    const message = parsed.error.issues.find(issue => !issue.path.length)?.message;
    return { error: message ?? "Confira o número do processo, a OAB, o tribunal e as datas." };
  }
  if (caseId && (!z.uuid().safeParse(caseId).success || !await caseRow(getSql(), actor, caseId)))
    return { error: "Caso indisponível." };
  const limit = checkRateLimit("legal-djen:" + actor.organizationId + ":" + actor.userId, { windowMs: 60_000, max: 10 });
  if (!limit.allowed) return { error: "Aguarde um minuto antes de fazer outra consulta." };
  try {
    const result = await searchDjen(parsed.data);
    const writeCase = caseId && canUseModule(actor, "legal", true) ? caseId : null;
    return {
      total: result.total,
      filters: parsed.data,
      items: result.items.map(item => ({
        ...item, ...(writeCase && item.active ? { token: djenImportToken(item, actor, writeCase) } : {}),
      })),
    };
  } catch (error) {
    return { error: error instanceof LegalError ? error.message : "Não foi possível consultar o DJEN." };
  }
}

export async function addDjenToCase(caseId: string, _: ActionFeedback, data: FormData): Promise<ActionFeedback> {
  const actor = await requireVertical("legal", true);
  const token = z.string().max(1300).regex(/^[\w-]+\.[\w-]+$/).safeParse(data.get("publication"));
  if (!token.success || !z.uuid().safeParse(caseId).success) return { error: "Refaça a consulta para vincular a publicação." };
  try {
    const inserted = await saveDjenPublication(actor, caseId, token.data);
    revalidatePath("/advocacia");
    return { notice: inserted ? "Publicação vinculada ao histórico." : "Esta publicação já está no histórico." };
  } catch (error) {
    return { error: error instanceof LegalError ? error.message : "Não foi possível vincular a publicação." };
  }
}
