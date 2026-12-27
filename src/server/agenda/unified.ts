import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { trainingEvents } from "@/server/academy/integrations";
import { socialEvents } from "./social-events";
import { outreachEvents } from "./outreach-events";
import { businessEvents } from "./business-events";
import type { UnifiedEntry } from "./unified-types";

export async function unifiedEvents(
  viewer: SessionContext,
  start: Date,
  end: Date,
  timezone: string,
  team: boolean,
  member?: string,
  modulesOnly = false,
): Promise<UnifiedEntry[]> {
  const org = viewer.organizationId,
    sql = getSql();
  const [modules, members] = await Promise.all([
    sql<
      { module: string }[]
    >`select module from settings_module where organization_id=${org}`,
    member || viewer.access?.memberId
      ? []
      : sql<
          { id: string }[]
        >`select id from member where organization_id=${org} and user_id=${viewer.userId} limit 1`,
  ]);
  const memberId = member || viewer.access?.memberId || members[0]?.id;
  if (!memberId) return [];
  const input = {
    org,
    viewer,
    start,
    end,
    timezone,
    team,
    memberId,
    modules: new Set(modules.map((m) => m.module)),
  };
  const rows = modulesOnly ? [await businessEvents(input,true)] : await Promise.all([
    trainingEvents(input),
    socialEvents(input),
    businessEvents(input),
    outreachEvents(input),
  ]);
  const out = new Map<string, UnifiedEntry>();
  for (const item of rows.flat()) {
    if (!item.recordHref?.startsWith("/") || item.recordHref.startsWith("//"))
      continue;
    if (
      item.instant !== undefined &&
      (item.instant < start.getTime() || item.instant >= end.getTime())
    )
      continue;
    out.set(item.kind + ":" + item.id + ":" + item.day + ":" + item.time, item);
  }
  return [...out.values()];
}
