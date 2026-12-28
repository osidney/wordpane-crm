import { asc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getDb, getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { createDealSchema } from "@/lib/pipeline-deals";
import { notLabContact } from "@/server/analytics/shared";
import { contactScope } from "@/server/access/scope";
import { getBranding } from "@/server/branding";
import { commerceAdmin, commerceEnabled } from "@/server/commerce-access";
import { publish } from "@/server/events/bus";
import { funnelDirectory } from "@/server/funnels/settings";
import { recordLeadCreated } from "@/server/leads/stage-history";
import { mismoOrigen } from "@/server/oauth/puerta";
import { teamDirectory } from "@/server/team/directory";

export const dynamic = "force-dynamic";

const { contact, lead, pipelineStage: stage, member } = schema;

function eligibleContacts(session: SessionContext) {
  // Sem acesso ao diretório, só mostrar contatos já visíveis no funil ou na caixa de entrada.
  const hasDirectory = canUseModule(session, "contacts");
  const hasInbox = canUseModule(session, "inbox");
  return scoped(contact.organizationId, session.organizationId, contactScope(session), isNull(contact.archivedAt), notLabContact(contact.id),
    hasDirectory ? undefined : or(
      sql`exists(select 1 from lead l where l.organization_id = ${contact.organizationId} and l.contact_id = ${contact.id} and l.removed_from_funnel_at is null)`,
      hasInbox ? sql`exists(select 1 from conversation c where c.organization_id = ${contact.organizationId} and c.contact_id = ${contact.id} and not c.is_test)` : undefined,
    ));
}

export const GET = withAuth(async (session, req: Request) => {
  if (!canUseModule(session, "pipeline", true)) return apiError(403, "denied", "Sem acesso para criar negociações.");
  const org = session.organizationId;
  const db = getDb();
  const query = new URL(req.url).searchParams.get("q");
  if (query !== null) {
    const parsed = z.string().trim().max(100).safeParse(query);
    if (!parsed.success) return apiError(422, "invalid_search", "Pesquisa muito longa.");
    const term = "%" + parsed.data.replace(/[\\%_]/g, "\\$&") + "%";
    const digits = parsed.data.replace(/\D/g, "");
    const contacts = await db.select({ id: contact.id, name: contact.name, phone: contact.phone, channel: contact.channel })
      .from(contact).where(scoped(contact.organizationId, org, eligibleContacts(session),
        or(ilike(contact.name, term), ilike(contact.phone, term),
          digits.length >= 3 ? sql`regexp_replace(${contact.phone}, '[^0-9]', '', 'g') like ${"%" + digits + "%"}` : undefined)))
      .orderBy(asc(contact.name), asc(contact.id)).limit(20);
    return Response.json({ contacts }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const [funnels, stages, team, { currency }, services] = await Promise.all([
    funnelDirectory(org),
    db.select({ id: stage.id, funnelId: stage.funnelId, name: stage.name })
      .from(stage).where(scoped(stage.organizationId, org, eq(stage.kind, "open"))).orderBy(asc(stage.position)),
    teamDirectory(org, session.userId),
    getBranding(org),
    commerceAdmin(session) && await commerceEnabled(org)
      ? getSql()<{ name: string }[]>`select distinct data->>'name' as name from commerce_plan
          where organization_id=${org} and published and length(data->>'name') between 1 and 120 order by name limit 250`
      : [],
  ]);
  const active = await db.select({ id: member.id }).from(member)
    .where(scoped(member.organizationId, org, eq(member.teamInvitationPending, false)));
  const activeIds = new Set(active.map(row => row.id));
  return Response.json({ funnels, stages, currency, services: services.map(row => row.name),
    team: { current: activeIds.has(team.current) ? team.current : "", members: team.members.filter(person => activeIds.has(person.id)) } });
});

export const POST = withAuth(async (session, req: Request) => {
  if (!canUseModule(session, "pipeline", true)) return apiError(403, "denied", "Sem acesso para criar negociações.");
  if (!mismoOrigen(req) || req.headers.get("sec-fetch-site") === "cross-site")
    return apiError(403, "origin", "Origem inválida.");
  const body = await parseBody(req, createDealSchema);
  if (!body.ok) return body.response;
  const org = session.organizationId;
  const { funnelId, ...fields } = body.data;
  const { contactId, stageId, dealOwnerId, dealRequestId } = fields;
  const currency = fields.amountCents === null ? null : (await getBranding(org)).currency;
  const result = await getDb().transaction(async tx => {
    // Serializar pelo cadastro, inclusive se ainda não existe cartão principal.
    const [person] = await tx.select({ id: contact.id }).from(contact)
      .where(scoped(contact.organizationId, org, eligibleContacts(session), eq(contact.id, contactId))).for("update");
    if (!person) return apiError(404, "contact", "Contato indisponível.");
    const existingRequest = async () => {
      const [existing] = await tx.select({ id: lead.id, contactId: lead.contactId, removed: lead.removedFromFunnelAt })
        .from(lead).where(scoped(lead.organizationId, org, eq(lead.dealRequestId, dealRequestId))).limit(1);
      if (!existing) return null;
      return existing.contactId === contactId && !existing.removed
        ? Response.json({ id: existing.id })
        : apiError(409, "conflict", "Atualize o funil antes de tentar novamente.");
    };
    const replay = await existingRequest();
    if (replay) return replay;
    const [destination] = await tx.select({ id: stage.id }).from(stage)
      .where(scoped(stage.organizationId, org, eq(stage.id, stageId), eq(stage.funnelId, funnelId), eq(stage.kind, "open"))).for("share");
    if (!destination) return apiError(422, "stage", "Escolha uma etapa em aberto no funil selecionado.");
    if (dealOwnerId) {
      const [owner] = await tx.select({ id: member.id }).from(member)
        .where(scoped(member.organizationId, org, eq(member.id, dealOwnerId), eq(member.teamInvitationPending, false))).for("share");
      if (!owner) return apiError(422, "owner", "Responsável indisponível.");
    }
    const [primary] = await tx.select({ id: lead.id }).from(lead)
      .where(scoped(lead.organizationId, org, eq(lead.contactId, contactId), eq(lead.isPrimary, true))).limit(1);
    const [last] = await tx.select({ position: sql<number>`coalesce(max(${lead.position}), -1)` }).from(lead)
      .where(scoped(lead.organizationId, org, eq(lead.stageId, stageId)));
    const now = new Date();
    const insert = async (isPrimary: boolean) => tx.insert(lead).values({
      id: newId("lead"), organizationId: org, ...fields, currency, isPrimary,
      position: (last?.position ?? -1) + 1, lastActivityAt: now,
    }).onConflictDoNothing().returning({ id: lead.id });
    let [created] = await insert(!primary);
    if (!created && !primary) {
      // Uma automação também pode ter aberto a primeira oportunidade.
      [created] = await insert(false);
    }
    if (!created) return await existingRequest() ?? apiError(409, "conflict", "Atualize o funil e tente novamente.");
    await recordLeadCreated({ organizationId: org, contactId, leadId: created.id, stageId,
      actorUserId: session.userId, occurredAt: now, source: "dueno" }, tx);
    return created;
  });
  if (result instanceof Response) return result;
  publish(org, { type: "lead.created", data: {} });
  return Response.json(result, { status: 201 });
});
