import { and, desc, eq, not, sql } from "drizzle-orm";
import { apiError, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { canUseModule } from "@/lib/auth/crm-access";
import { contactScope, conversationScope } from "@/server/access/scope";
import { isGroupContact } from "@/server/inbox/queries";
import { assess, keys, signals, type Signals } from "@/lib/agent-opportunities";

export const GET = withAuth(async (s, req: Request) => {
  const page = Math.min(
    10000,
    Math.max(
      1,
      Math.floor(Number(new URL(req.url).searchParams.get("page"))) || 1,
    ),
  );
  const search = new URL(req.url).searchParams.get("q")?.trim().slice(0, 100);
  if (
    s.role !== "owner" ||
    !canUseModule(s, "pipeline") ||
    !canUseModule(s, "inbox")
  )
    return apiError(403, "forbidden", "Acesso restrito ao proprietário.");
  const { lead: l, conversation: c, contact: p, pipelineStage: st } = schema;
  const flags = {
    overdue: sql<boolean>`${l.nextDue} is not null and ${l.nextDue}<now()`,
    unread: sql<boolean>`${c.unreadCount}>0`,
    high: sql<boolean>`coalesce(${l.priority}='alta',false)`,
    idle: sql<boolean>`greatest(${l.createdAt},${l.lastActivityAt},${c.lastMessageAt}) <= now()-interval '7 days'`,
    missing: sql<boolean>`${l.nextDue} is null`,
  } satisfies Record<keyof Signals, unknown>;
  const score = sql.join(
    keys.map(
      (k) =>
        sql`case when ${flags[k]} then ${signals[k].points}::int else 0 end`,
    ),
    sql` + `,
  );
  const rows = await getDb()
    .select({ conversation: c.id, name: p.name, stage: st.name, ...flags })
    .from(l)
    .innerJoin(
      st,
      and(eq(st.organizationId, l.organizationId), eq(st.id, l.stageId)),
    )
    .innerJoin(
      p,
      and(eq(p.organizationId, l.organizationId), eq(p.id, l.contactId)),
    )
    .innerJoin(
      c,
      and(eq(c.organizationId, l.organizationId), eq(c.contactId, l.contactId)),
    )
    .where(
      scoped(
        l.organizationId,
        s.organizationId,
        eq(st.kind, "open"),
        sql`${l.removedFromFunnelAt} is null`,
        eq(c.archived, false),
        eq(c.isTest, false),
        not(isGroupContact),
        contactScope(s),
        conversationScope(s),
        sql`${p.archivedAt} is null`,
        search
          ? sql`(strpos(lower(${p.name}),lower(${search}))>0 or strpos(${p.waIdentity},${search})>0)`
          : sql`(${score})>0`,
      ),
    )
    .orderBy(desc(score), sql`${l.nextDue} asc nulls last`, l.id, c.id)
    .limit(21)
    .offset((page - 1) * 20);
  return Response.json(
    {
      more: rows.length > 20,
      items: rows
        .slice(0, 20)
        .map(({ conversation, name, stage, ...flags }) => ({
          conversation,
          name,
          stage,
          ...assess(flags),
        })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
