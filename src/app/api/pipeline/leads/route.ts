import { createPipelineDeal, eligibleContacts } from "@/server/leads/create";
import { asc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { createDealSchema } from "@/lib/pipeline-deals";
import { getBranding } from "@/server/branding";
import { commerceAdmin, commerceEnabled } from "@/server/commerce-access";
import { funnelDirectory } from "@/server/funnels/settings";
import { mismoOrigen } from "@/server/oauth/puerta";
import { teamDirectory } from "@/server/team/directory";

export const dynamic = "force-dynamic";

const { contact, pipelineStage: stage, member } = schema;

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
  return createPipelineDeal(session,body.data);
});
