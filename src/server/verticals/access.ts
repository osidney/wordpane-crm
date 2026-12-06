import { notFound } from "next/navigation";
import { getSql } from "@/lib/db";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { isVerticalId, type VerticalId } from "@/lib/verticals";

export async function enabledVerticals(org: string): Promise<VerticalId[]> {
  const rows = await getSql()<{ module: string }[]>`select module from settings_module where organization_id=${org}`;
  return rows.map(row => row.module).filter(isVerticalId);
}

export async function verticalActive(org: string, module: VerticalId) {
  const [row] = await getSql()`select 1 from settings_module where organization_id=${org} and module=${module}`;
  return !!row;
}

export async function requireVertical(module: VerticalId, write = false) {
  const actor = await getSessionOrNull();
  if (!actor || !canUseModule(actor, module, write) || !await verticalActive(actor.organizationId, module)) notFound();
  return actor;
}
