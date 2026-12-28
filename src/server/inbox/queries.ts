import { wameDirectory } from "@/server/channels/wame";
import { canConfigure } from "@/lib/auth/roles";
import { slaClock, slaTarget } from "@/lib/sla";
import { slaCycleStart } from "@/server/sla/response";
import { slaFor, slaSchedule } from "@/server/sla/settings";
import { conversationScope } from "@/server/access/scope";
import type { SessionContext } from "@/lib/auth/session";
import { isUazGroup, uazKey } from "@/lib/uaz-account";
import { uazDirectory, uazEnabled } from "@/server/uazapi/settings";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isWindowOpen, replyWindow, windowRemainingMs } from "@/server/inbox/window";
import { capabilitiesFor, windowMsFor } from "@/server/channels/capabilities";
import type { ConversationDto } from "@/lib/types";
import { businessTimezone } from "@/server/analytics/period";
import { finDePausa, type DuracionPausa } from "@/server/inbox/reactivacion";
import { aFecha, esperaConVentana, esperaDesdeSql } from "@/server/inbox/esperando";
import type { EsperaDto } from "@/lib/esperando";

/**
 * 018 — El anuncio de origen viaja con la conversación. La llave única
 * (organización, conversación) garantiza a lo más una fila por renglón, así
 * que el LEFT JOIN no multiplica la lista.
 */
export const isGroupContact = sql`(${schema.contact.channel}='whatsapp' and ${schema.contact.waIdentity} ~ '@g[.]us$')`;
export const visibleUazGroup = () => sql`crm_uaz_group_visible(${schema.contact.organizationId}, ${schema.contact.channel}, ${schema.contact.waIdentity}, ${uazEnabled()})`;

const anuncioDeLaConversacion = and(
  eq(schema.adAttribution.organizationId, schema.conversation.organizationId),
  eq(schema.adAttribution.conversationId, schema.conversation.id)
);

const anuncioDeLista = {
  id: schema.adAttribution.id,
  headline: schema.adAttribution.headline,
  sourceId: schema.adAttribution.sourceId,
  sourceType: schema.adAttribution.sourceType,
};

function aAnuncioDeLista(
  fila: {
    id: string | null;
    headline: string | null;
    sourceId: string | null;
    sourceType: string | null;
  } | null
): ConversationDto["anuncio"] {
  // Sin fila, drizzle devuelve el objeto con todo en null (o null a secas).
  if (!fila?.id) return null;
  return {
    headline: fila.headline,
    sourceId: fila.sourceId,
    sourceType: fila.sourceType,
  };
}

export async function listConversations(
  organizationId: string,
  since?: Date,
  /** 077 — La hora con la que se decide quién espera a una persona. */
  ahora: Date = new Date(),
  includePostponedFor?: string,
  viewer?: SessionContext,
  ids?: string[],
): Promise<ConversationDto[]> {
  const db = getDb();
  const sla = await slaFor(organizationId);
  const schedule = sla?.businessHours ? await slaSchedule(organizationId) : null;
  const clock = sla && slaClock(sla, schedule?.timezone ?? "UTC", schedule?.week ?? {});
  // 064 — `organization_id` primero: es la primera columna de
  // `message_org_conv_idx`. Sin ella Postgres recorre TODOS los mensajes por
  // cada conversación de la lista (segundos con unas decenas de miles).
  const previewSql = sql<string | null>`case when ${isGroupContact} then (
    select coalesce(m.text, m.type)
    from message m
    where m.organization_id = ${schema.conversation.organizationId}
      and m.conversation_id = ${schema.conversation.id}
    order by coalesce(m.wa_timestamp, m.created_at) desc, m.created_at desc
    limit 1
  ) else (
    select coalesce(m.text, m.type)
    from message m
    where m.organization_id = ${schema.conversation.organizationId}
      and m.conversation_id = ${schema.conversation.id}
    order by m.created_at desc
    limit 1
  ) end`;
  const stageSql = sql<{ name: string; color: string | null } | null>`(
    select json_build_object('name', s.name, 'color', s.color) from lead l
    join pipeline_stage s on s.id = l.stage_id and s.organization_id = l.organization_id
    where l.is_primary and l.organization_id = ${schema.contact.organizationId} and l.contact_id = ${schema.contact.id} and l.removed_from_funnel_at is null
    limit 1
  )`;

  const activeReturn = sql`
    r.conversation_id = ${schema.conversation.id}
      and r.organization_id = ${schema.conversation.organizationId}
      and r.due > ${ahora.toISOString()}::timestamptz
  `;
  const postponedUntil = includePostponedFor
    ? sql<string | null>`(
        select (extract(epoch from r.due) * 1000)::text
        from conversation_return r
        where ${activeReturn} and r.user_id = ${includePostponedFor} and not ${schema.conversation.archived}
      )`
    : sql<null>`null`;

  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      preview: previewSql,
      stage: stageSql,
      instagramOrigin: sql<ConversationDto["instagramOrigin"]>`case when ${schema.conversation.channel} = 'instagram' then (
        select json_build_object('rule',r.name,'postId',e.post_id,'username',e.person_username)
        from instagram_automation_event e
        join instagram_automation r on r.id=e.automation_id and r.organization_id=e.organization_id
        join lead l on l.id=e.lead_id and l.organization_id=e.organization_id
        where e.organization_id=${schema.conversation.organizationId} and l.contact_id=${schema.contact.id} and e.kind='comment'
        order by e.received_at desc limit 1
      ) else null end`,
      postponedUntil,
      anuncio: anuncioDeLista,
      // 077: desde cuándo espera a una persona. Las subconsultas solo corren
      // para las que pueden estar esperando: las demás cortan en el `case`.
      slaSince: sla ? sql<string | null>`case when not ${schema.conversation.archived} and not ${isGroupContact}
        and (${schema.conversation.lastInboundAt} is not null or ${schema.conversation.handoffAt} is not null)
        then ${slaCycleStart("conversation")} end` : sql<null>`null`,
      slaTeams: sla && Object.keys(sla.teams).length ? sql<string[] | null>`(
        select m.crm_groups from member m where m.id=${schema.conversation.assigneeId}
          and m.organization_id=${schema.conversation.organizationId}
      )` : sql<null>`null`,
      esperaDesde: sql<string | null>`case when ${isGroupContact} then null else ${esperaDesdeSql({ ahora })} end`,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.isTest, false),
        visibleUazGroup(),
        sql`(not exists(select 1 from conversation_return r where ${activeReturn}) or ${postponedUntil} is not null)`,
        ids ? inArray(schema.conversation.id, ids) : undefined,
        since ? gt(schema.conversation.updatedAt, since) : undefined,
        conversationScope(viewer)
      )
    )
    .orderBy(desc(sql`coalesce(${schema.conversation.lastMessageAt}, ${schema.conversation.createdAt})`));

  const [accounts, wameName, memberId] = await Promise.all([
    uazDirectory(organizationId),
    wameDirectory(organizationId),
    sla && viewer && !viewer.access ? db.select({ id: schema.member.id }).from(schema.member)
      .where(and(eq(schema.member.organizationId, organizationId), eq(schema.member.userId, viewer.userId)))
      .then(([member]) => member?.id) : viewer?.access?.memberId,
  ]);
  return rows.map((r) => {
    const start = aFecha(r.slaSince);
    const target = sla && slaTarget(sla, r.conversation.channel, r.slaTeams ?? []);
    const wait = sla && clock && start && target && !r.postponedUntil ? {
      since: start.toISOString(),
      warningAt: clock.after(start, Math.max(0, target - sla.warning)).toISOString(),
      dueAt: clock.after(start, target).toISOString(),
      notify: (!!memberId && memberId === r.conversation.assigneeId) ||
        Boolean(sla.notifyManagers && canConfigure(viewer?.role)),
    } : null;
    return {
      ...serializeConversation(
        r.conversation,
        r.contact,
        r.preview,
        r.stage?.name ?? null,
        aAnuncioDeLista(r.anuncio),
        esperaConVentana(r.conversation, aFecha(r.esperaDesde), { ahora }),
        Boolean(accounts.get(uazKey(r.contact.waIdentity))?.active),
        wameName(r.contact.waIdentity) ?? accounts.get(uazKey(r.contact.waIdentity))?.name
      ),
      stageColor: r.stage?.color ?? null,
      ...(sla ? { sla: wait } : {}),
      ...(r.instagramOrigin ? { instagramOrigin: r.instagramOrigin } : {}),
      ...(r.postponedUntil ? { postponedUntil: new Date(Number(r.postponedUntil)).toISOString() } : {}),
    };
  });
}

export async function getConversation(
  organizationId: string,
  conversationId: string
) {
  const db = getDb();
  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
      anuncio: anuncioDeLista,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .leftJoin(schema.adAttribution, anuncioDeLaConversacion)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId),
        visibleUazGroup()
      )
    )
    .limit(1);
  const row = rows[0];
  return row ? { ...row, anuncio: aAnuncioDeLista(row.anuncio) } : null;
}

export async function listMessages(
  organizationId: string,
  conversationId: string,
  since?: Date
) {
  const db = getDb();
  return db
    .select({ message: schema.message, media: schema.mediaAsset })
    .from(schema.message)
    .leftJoin(
      schema.mediaAsset,
      eq(schema.message.mediaAssetId, schema.mediaAsset.id)
    )
    .where(
      scoped(
        schema.message.organizationId,
        organizationId,
        eq(schema.message.conversationId, conversationId),
        since ? gt(schema.message.createdAt, since) : undefined
      )
    )
    .orderBy(schema.message.createdAt);
}

export function serializeConversation(
  c: typeof schema.conversation.$inferSelect,
  contact: typeof schema.contact.$inferSelect,
  preview: string | null = null,
  stageName: string | null = null,
  anuncio: ConversationDto["anuncio"] = null,
  /**
   * 077 — Solo la lista lo calcula (`listConversations`). Quien serializa una
   * sola conversación (el PATCH) lo deja en null: la Bandeja relee la lista
   * con el evento que publica.
   */
  espera: EsperaDto | null = null,
  uazConfigured = false,
  accountName?: string
): ConversationDto {
  const wame = contact.waIdentity.startsWith("wame:");
  const uaz = !wame && c.channel === "whatsapp" && uazConfigured;
  const group = c.channel === "whatsapp" && isUazGroup(contact.waIdentity);
  const caps = capabilitiesFor(c.channel);
  const windowOpen = uaz || isWindowOpen(c.lastInboundAt, new Date(), windowMsFor(c.channel));
  // A WAME não envia a etiqueta HUMAN_AGENT de Instagram e Messenger.
  const reply =
    !wame && caps.humanAgentWindowMs !== null
      ? replyWindow(c.channel, c.lastInboundAt)
      : null;
  return {
    id: c.id,
    assigneeId: c.assigneeId,
    channel: c.channel,
    accountName: wame ? accountName ?? "WAME" : c.channel === "whatsapp" ? accountName : undefined,
    group,
    feedbackAvailable: !wame && !group && c.channel === "whatsapp" && !c.isTest && !/^(form:|prospect-email:)/.test(contact.waIdentity),
    contact: { id: contact.id, name: contact.name, phone: contact.phone },
    stageName,
    aiEnabled: !group && c.aiEnabled,
    handoffAt: c.handoffAt?.toISOString() ?? null,
    aiPausedUntil: c.aiPausedUntil?.toISOString() ?? null,
    handoffReason: c.handoffReason,
    archived: Boolean(c.archived),
    messageSignatureEnabled: c.messageSignatureEnabled,
    lastInboundAt: c.lastInboundAt?.toISOString() ?? null,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    unreadCount: c.unreadCount,
    windowOpen,
    windowRemainingMs: uaz ? Number.MAX_SAFE_INTEGER : windowRemainingMs(
      c.lastInboundAt,
      new Date(),
      windowMsFor(c.channel)
    ),
    humanWindow: reply
      ? { open: reply.humanAgentTag, remainingMs: reply.humanAgentTag ? reply.operatorRemainingMs : 0 }
      : null,
    composer: {
      ...(uaz ? {uazapi:true} : {}),
      ...(wame ? { wame: true } : {}),
      media: !wame && caps.outboundMedia,
      structured: !wame && !group && caps.structuredMessages,
      // 039: la UI solo ofrece «Responder» donde el canal cita.
      quoteReply: !wame && caps.quoteReplies,
    },
    preview,
    espera: c.archived || group || (wame && !windowOpen) ? null : espera,
    anuncio,
  };
}

export async function updateConversation(
  organizationId: string,
  conversationId: string,
  patch: {
    aiEnabled?: boolean;
    reactivate?: boolean;
    markRead?: boolean;
    messageSignatureEnabled?: boolean;
    /** 076 — Cuánto dura la pausa al apagar la IA. Sin él, indefinida. */
    pauseFor?: DuracionPausa;
  }
) {
  const db = getDb();
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.aiEnabled !== undefined) {
    set.aiEnabled = patch.aiEnabled;
    // «Hasta mañana» es en la zona del negocio: la de su agenda.
    set.aiPausedUntil = patch.aiEnabled
      ? null
      : patch.pauseFor && patch.pauseFor !== "indefinida"
        ? finDePausa(patch.pauseFor, await businessTimezone(organizationId))
        : null;
  }
  if (patch.reactivate) {
    set.handoffAt = null;
    set.handoffReason = null;
    set.aiEnabled = patch.aiEnabled ?? true;
    set.aiPausedUntil = null;
  }
  if (patch.markRead) set.unreadCount = 0;
  if (patch.messageSignatureEnabled !== undefined) set.messageSignatureEnabled = patch.messageSignatureEnabled;

  const updated = await db
    .update(schema.conversation)
    .set(set)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId)
      )
    )
    .returning();
  return updated[0] ?? null;
}
