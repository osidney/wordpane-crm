import type { StageMove } from "@/lib/stage-agent";
import { published } from "@/server/ai/team-store";
import { capabilitiesFor } from "@/server/channels/capabilities";
import { additionalActions } from "@/server/leads/pending-actions";
import { agendaEnabled } from "@/server/agenda/flag";
import { canUseModule } from "@/lib/auth/crm-access";
import { funnelDirectory } from "@/server/funnels/settings";
import { contactScope, conversationScope } from "@/server/access/scope";
import { memberPhotos, teamDirectory } from "@/server/team/directory";
import { cardOwnerId } from "@/lib/pipeline-owner";
import { wameDirectory } from "@/server/channels/wame";
import { uazKey } from "@/lib/uaz-account";
import { uazDirectory } from "@/server/uazapi/settings";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {marketingEnabled} from "@/server/marketing/access";
import { acquisitions } from "@/server/marketing/analytics/acquisition";
import { getBranding } from "@/server/branding";
import { boardLeadOrder } from "@/server/leads/board-order";

export const dynamic = "force-dynamic";

/** Datos completos del kanban: etapas ordenadas + tarjetas con su contacto. */
export const GET = withAuth(async (session) => {
  const db = getDb();

  const stages = await db
    .select()
    .from(schema.pipelineStage)
    .where(scoped(schema.pipelineStage.organizationId, session.organizationId))
    .orderBy(asc(schema.pipelineStage.position));

  const scope = conversationScope(session,"suggestion_chat");
  const leads = await db
    .select({
      lead: schema.lead,
      additionalActions,
      contact: schema.contact,
      lastMessageAt: schema.conversation.lastMessageAt,
      conversationOwner:schema.conversation.assigneeId,
      conversationId: schema.conversation.id,
      moves: sql<StageMove[] | null>`case when ${schema.conversation.id} is not null then (
        select jsonb_agg(jsonb_build_object(
          'id', h.id, 'agent', h.agent_snapshot, 'from', h.from_stage_name, 'to', h.to_stage_name,
          'stage', h.to_stage_id, 'at', h.occurred_at at time zone 'UTC', 'latest', h.n=1
        ) order by h.n) filter (where h.source='bot' and h.from_stage_name is not null and not h.approximate)
        from (
          select id, source, agent_snapshot, from_stage_name, to_stage_name, to_stage_id, occurred_at,
            approximate, row_number() over (order by occurred_at desc, created_at desc, id desc) n
          from lead_stage_event
          where organization_id=${schema.lead.organizationId} and lead_id=${schema.lead.id}
          order by occurred_at desc, created_at desc, id desc limit 5
        ) h
      ) end`,
      aiSuggestion: sql<boolean>`exists (
        select 1 from funnel_ai_suggestion a
        join conversation suggestion_chat on suggestion_chat.id=a.conversation_id and suggestion_chat.organization_id=a.organization_id
        join pipeline_stage s on s.id=a.from_stage and s.organization_id=a.organization_id
        join pipeline_stage t on t.id=a.to_stage and t.organization_id=s.organization_id and t.funnel_id=s.funnel_id
        join sales_funnel f on f.id=s.funnel_id and f.organization_id=s.organization_id
        where a.organization_id=${schema.lead.organizationId} and a.lead_id=${schema.lead.id} and suggestion_chat.contact_id=${schema.lead.contactId} and a.from_stage=${schema.lead.stageId}
          and a.state='pending' and f.ai_mode='suggest' and s.kind='open' and t.kind='open' and t.position>s.position
          and f.ai_rules @> jsonb_build_array(jsonb_build_object('stageId',t.id)) ${scope ? sql`and ${scope}` : sql``}
      )`,
    })
    .from(schema.lead)
    .innerJoin(schema.contact, and(eq(schema.lead.contactId, schema.contact.id), eq(schema.lead.organizationId, schema.contact.organizationId)))
    .leftJoin(
      schema.conversation,
      and(
        eq(schema.conversation.contactId, schema.contact.id),
        eq(schema.conversation.organizationId,schema.lead.organizationId),
        conversationScope(session),
        eq(schema.conversation.isTest, false)
      )
    )
    .where(scoped(schema.lead.organizationId, session.organizationId, isNull(schema.lead.removedFromFunnelAt), contactScope(session)))
    .orderBy(...boardLeadOrder);

  // La moneda del negocio viaja con el tablero: el cliente suma sus columnas y
  // necesita saber cuál es la única sumable, sin adivinarla ni pedirla aparte.
  const canReviewJourney = session.role==="owner" && await marketingEnabled(session.organizationId);
  const origins = await acquisitions(session, leads.map(r=>r.contact.id));
  const { currency } = await getBranding(session.organizationId);

  const [accounts, wameName] = await Promise.all([uazDirectory(session.organizationId), wameDirectory(session.organizationId)]);
  const team=await teamDirectory(session.organizationId,session.userId);
  const names=new Map(team.members.map(m=>[m.id,m.name]));
  const owners = new Set<string>();
  for (const row of leads) {
    const id = cardOwnerId({ dealOwnerId: row.lead.dealOwnerId, nextOwner: row.lead.nextOwner, conversationOwner: row.conversationOwner });
    if (id && names.has(id)) owners.add(id);
  }
  const actors = new Set(leads.flatMap(r => r.moves?.map(m => m.agent?.id).filter(Boolean) ?? []));
  const photos = actors.size ? (await published(session.organizationId)).config.agents
    .filter(a => actors.has(a.id) && a.policy?.photo && !a.policy.hidePortrait)
    .map(a => [a.id, a.policy?.photo]) : [];
  return Response.json({
    agentPhotos: Object.fromEntries(photos),
    ownerPhotos: await memberPhotos(session.organizationId, owners),
    funnels:await funnelDirectory(session.organizationId),
    team,
    currency,
    stages: stages.map((s) => ({
      id: s.id, funnelId:s.funnelId,
      name: s.name,
      color: s.color,
      emoji: s.emoji,
      position: s.position,
      kind: s.kind,
    })),
    leads: leads.map((r) => ({
      acquisition: r.lead.isPrimary ? origins.get(r.contact.id) : undefined,
      canReviewJourney: session.role==="owner" && canReviewJourney,
      canSeeServices: canUseModule(session, "contacts"),
      contactArchived: !!r.contact.archivedAt,
      id: r.lead.id,
      dealTitle: r.lead.dealTitle,
      serviceName: r.lead.serviceName,
      dealCycle: r.lead.dealCycle,
      dealOwnerId: r.lead.dealOwnerId,
      dealOwnerName: names.get(r.lead.dealOwnerId ?? "") ?? null,
      isPrimary: r.lead.isPrimary,
      serviceState: r.lead.serviceState,
      additionalActions: r.additionalActions,
      allowAudio: !r.contact.waIdentity.startsWith("wame:") && r.contact.channel === "whatsapp" && capabilitiesFor(r.contact.channel).outboundMedia,
      uazapi: r.contact.channel === "whatsapp" && Boolean(accounts.get(uazKey(r.contact.waIdentity))?.active),
      canSchedule: agendaEnabled() && canUseModule(session, "calendar", true) && canUseModule(session, "inbox", true),
      nextAction:r.lead.nextAction,nextOwner:r.lead.nextOwner,nextOwnerName:names.get(r.lead.nextOwner??"")??null,
      reminderMinutes:r.lead.reminderMinutes,nextDue:r.lead.nextDue?.toISOString()??null,nextVersion:r.lead.nextVersion,conversationOwner:r.conversationOwner,
      stageId: r.lead.stageId,
      position: r.lead.position,
      lastMessageAt: r.lastMessageAt?.toISOString() ?? null,
      conversationOwnerName: names.get(r.conversationOwner ?? "") ?? null,
      lastActivityAt: r.lead.lastActivityAt?.toISOString() ?? null,
      amountCents: r.lead.amountCents,
      currency: r.lead.currency,
      priority: r.lead.priority,
      contact: {
        id: r.contact.id,
        name: r.contact.name,
        phone: r.contact.phone,
        channel: r.contact.channel,
        formName: r.contact.waIdentity.startsWith("form:") ? String(r.contact.ficha?.["Formulário"] || "Formulário") : undefined,
        accountName: wameName(r.contact.waIdentity) ?? (r.contact.channel === "whatsapp" ? accounts.get(uazKey(r.contact.waIdentity))?.name : undefined),
      },
      conversationId: r.conversationId,
      moves: r.moves ?? [],
      aiSuggestion: r.aiSuggestion,
    })),
  });
});
