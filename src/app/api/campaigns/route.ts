import { consentEvidence } from "@/lib/campaign-consent";
import { registerConsents, consentStatus } from "@/server/campaigns/consent";
import { canReadContact } from "@/server/access/scope";
import { campaignReport, campaignVariantStats } from "@/server/campaigns/report";
import { campaignOutcomes } from "@/server/campaigns/outcomes";
import { suggestNextTest, suggestVariation } from "@/server/campaigns/experiment-ai";
import { checkRateLimit } from "@/lib/rate-limit";
import { getBranding } from "@/server/branding";
import type { SessionContext } from "@/lib/auth/session";
import { historyFilters } from "@/lib/campaign-report";
import { syncTemplates } from "@/server/whatsapp/templates";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { mismoOrigen } from "@/server/oauth/puerta";
import { getSql } from "@/lib/db";
import { googleBookingReady } from "@/server/sales/booking-access";
import {
  campaign,
  type Spec,
  draftCampaign,
  contactIds,
  segment,
  emptySegment,
} from "@/lib/wa-campaign";
import {
  CampaignError,
  enabled,
  candidates,
  overview,
  preview,
  launch,
  senderRef,
  validateContent,
} from "@/server/campaigns/service";
import { deliver } from "@/server/campaigns/worker";
import { getOrCreateConversation } from "@/server/inbox/ingest";
const id = z.string().uuid(),
  phone = z.string().regex(/^[1-9][0-9]{7,14}$/);
const revision = z.string().regex(/^[a-f0-9]{32}$/).optional();
function includesBooking(spec: Spec) {
  return [spec.first, spec.follow, ...(spec.alternatives ?? []).map(v => v.message)]
    .some(content => content?.kind === "text" && content.booking);
}
async function authorizedOutcomes(session: SessionContext, id: string) {
  if (needsConversationFilter(session) || !canUseModule(session, "pipeline") || !canUseModule(session, "results")) return;
  const org = session.organizationId;
  return campaignOutcomes(org, id, (await getBranding(org)).currency);
}

const goal = z.enum(["replies", "sales", "revenue"]);
const actions = z.discriminatedUnion("op", [
  z.object({ op: z.literal("suggestVariation"), body: z.string().trim().min(1).max(950), goal }).strict(),
  z.object({ op: z.literal("suggestNextTest"), id, goal }).strict(),
  z.object({
    op: z.literal("contacts"),
    sender: z.string().min(1).max(160),
    search: z.string().trim().max(150),
    page: z.number().int().min(0).max(100000),
    ids: contactIds.optional(),
  }),
  z.object({ op: z.literal("consentStatus"), contactId: z.string().min(1).max(160) }),
  z.object({ op: z.literal("consents"), evidence: consentEvidence,
    contacts: z.array(z.object({id:z.string().min(1).max(160),phone})).min(1).max(500) }),
  z.object({ op: z.literal("sync") }),
  z.object({ op: z.literal("save"), id: id.nullable(), spec: draftCampaign, revision }),
  z.object({ op: z.literal("preview"), spec: campaign }),
  z.object({
    op: z.literal("launch"),
    id, revision,
    spec: campaign,
    token: z.string().length(64),
    date: z.iso.datetime().nullable(),
  }),
  z.object({ op: z.enum(["pause", "resume", "duplicate"]), id }),
  z.object({
    op: z.literal("segment"),
    name: z.string().trim().min(1).max(80),
    filters: segment,
  }),
  z.object({
    op: z.literal("permission"),
    phone,
    allowed: z.boolean(),
    source: z.string().trim().min(3).max(200),
  }),
  z.object({ op: z.literal("test"), spec: campaign, phone, variant: z.number().int().min(1).max(5).optional() }),
]);
export const dynamic = "force-dynamic";
export const GET = withAuth(async (s, req: Request) => {
  const org = s.organizationId;
  if (!canUseModule(s, "campaigns") || !(await enabled(org)))
    return apiError(
      403,
      "forbidden",
      "Ative o módulo com uma conta administrativa.",
    );
  const q = new URL(req.url).searchParams;
  if (q.has("id")) {
    const ref = id.safeParse(q.get("id"));
    if (!ref.success) return apiError(422, "invalid", "Campanha inválida.");
    const page = z.coerce.number().int().min(0).max(100000).safeParse(q.get("page") ?? 0);
    const variant = z.coerce.number().int().min(0).max(5).safeParse(q.get("variant") ?? 0);
    const status = z.enum(Object.keys(historyFilters) as [keyof typeof historyFilters, ...(keyof typeof historyFilters)[]]).safeParse(q.get("status") || "all");
    if (!page.success || !variant.success || !status.success)
      return apiError(422, "invalid", "Filtros do histórico inválidos.");
    const [report, outcomes] = await Promise.all([
      campaignReport(org, ref.data, page.data, variant.data, status.data),
      authorizedOutcomes(s, ref.data),
    ]);
    return Response.json({ ...report, outcomes });
  }
  return Response.json(await overview(org));
});
export const POST = withAuth(async (s, req: Request) => {
  const org = s.organizationId;
  if (!mismoOrigen(req) || !canUseModule(s, "campaigns", true) || !(await enabled(org)))
    return apiError(403, "forbidden", "Ação indisponível.");
  const parsed = await parseBody(req, actions);
  if (!parsed.ok) return parsed.response;
  const a = parsed.data,
    sql = getSql();
  try {
    if ((a.op === "preview" || a.op === "launch" || a.op === "test") &&
        includesBooking(a.spec) && !canUseModule(s, "calendar", true))
      return apiError(403, "permission", "Seu perfil não permite oferecer agendamentos nesta campanha.");
    if (a.op === "suggestVariation" || a.op === "suggestNextTest") {
      if (!canUseModule(s, "agent"))
        return apiError(403, "permission", "Seu perfil não tem acesso ao assistente de IA.");
      if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
        return apiError(409, "simulator", "A demonstração local bloqueia consultas externas à IA. Crie uma variação manualmente.");
      if (!checkRateLimit("campaigns-ai:" + org + ":" + s.userId, { windowMs: 60000, max: 6 }).allowed)
        return apiError(429, "limit", "Aguarde um minuto antes de pedir outra sugestão.");
      const result = a.op === "suggestVariation"
        ? await suggestVariation(org, a.body, a.goal)
        : await suggestNextTest(org, await campaignVariantStats(org, a.id), await authorizedOutcomes(s, a.id), a.goal);
      if (!("data" in result)) return apiError(422, "ai", result.error || "Tente novamente.");
      return Response.json(result.data);
    }
    const segmentId = "spec" in a ? a.spec.filters.segment : a.op === "segment" ? a.filters.segment : undefined;
    if (segmentId && (!canUseModule(s,"contacts") || needsConversationFilter(s) ||
      !(await sql`select 1 from crm_label_segment where organization_id=${org} and id=${segmentId} and not archived`).length))
      return apiError(422,"segment","Revise o segmento ou as permissões de contatos.");
    if (a.op === "consentStatus") {
      if (!await canReadContact(s,a.contactId)) return apiError(404,"missing","Contato indisponível.");
      const [row] = await sql`select id,name,regexp_replace(phone,'[^0-9]','','g') phone from contact
        where organization_id=${org} and id=${a.contactId} and channel='whatsapp' and archived_at is null
        and coalesce(wa_identity,'') not like '%@g.us'`;
      if (!row || !phone.safeParse(row.phone).success) return apiError(404,"missing","Telefone indisponível.");
      return Response.json({...row,allowed:await consentStatus(org,row.phone)});
    }
    if (a.op === "consents") {
      const ids = a.contacts.map(c=>c.id);
      const rows = await sql`select id,regexp_replace(phone,'[^0-9]','','g') phone from contact
        where organization_id=${org} and id=any(${ids}::text[]) and channel='whatsapp' and archived_at is null
        and coalesce(wa_identity,'') not like '%@g.us'`;
      const linked = new Map(rows.map(c=>[c.id,c.phone]));
      if (a.contacts.some(c=>linked.get(c.id)!==c.phone)) throw new CampaignError("O cadastro mudou. Revise os contatos.");
      const added = await registerConsents(org,a.contacts.map(c=>c.phone),a.evidence.date+" · "+a.evidence.source);
      return Response.json({added});
    }
    if (a.op === "contacts") {
      await senderRef(org, a.sender);
      const rows = await candidates(org, a.sender, emptySegment, a.ids, {
        search: a.search,
        page: a.page,
      });
      return Response.json({
        rows: rows
          .slice(0, 25)
          .map(({ id, name, phone, reason }) => ({ id, name, phone, reason })),
        more: rows.length > 25,
      });
    }
    if (a.op === "sync") {
      await syncTemplates(org, true);
      return Response.json({ ok: true });
    }
    if (a.op === "save") {
      const key = a.id || randomUUID();
      const saved = a.id
        ? await sql`update wa_campaign set spec=${JSON.stringify(a.spec)}::text::jsonb,name=${a.spec.name} where id=${key} and organization_id=${org} and state='draft'
          and (md5(spec::text)=${a.revision ?? null} or (${a.revision ?? null}::text is null and spec=${JSON.stringify(a.spec)}::text::jsonb)) returning id,md5(spec::text) revision`
        : await sql`insert into wa_campaign(id,organization_id,name,spec) values(${key},${org},${a.spec.name},${JSON.stringify(a.spec)}::text::jsonb) returning id,md5(spec::text) revision`;
      if (!saved.length)
        throw new CampaignError("O rascunho mudou. Atualize a página.");
      return Response.json({ id: key, revision: saved[0]!.revision });
    }
    if (a.op === "preview") {
      const p = await preview(org, a.spec);
      return Response.json({
        groupError: p.groupError,
        pending: p.pending,
        count: p.recipients.length,
        groups: p.groups,
        sample: p.recipients.slice(0, 5).map((r) => r.name),
        excluded: p.excluded,
        token: p.token,
      });
    }
    if (a.op === "launch") await launch(org, a.id, a.spec, a.token, a.date, a.revision);
    if (a.op === "resume") {
      const [saved] = await sql`select spec from wa_campaign where organization_id=${org} and id=${a.id} and state='paused'`;
      const spec = campaign.safeParse(saved?.spec);
      if (!spec.success) throw new CampaignError("Confira os dados da campanha antes de retomar.");
      if (includesBooking(spec.data)) {
        if (!canUseModule(s, "calendar", true))
          return apiError(403, "permission", "Seu perfil não permite oferecer agendamentos nesta campanha.");
        if (!await googleBookingReady(org)) throw new CampaignError("Confira a conexão com o Google Agenda antes de retomar.");
      }
    }
    if (a.op === "pause" || a.op === "resume") {
      const changed =
        await sql`update wa_campaign set state=${a.op === "pause" ? "paused" : "scheduled"} where organization_id=${org} and id=${a.id} and state=${a.op === "pause" ? "scheduled" : "paused"} returning id`;
      if (!changed.length)
        throw new CampaignError("A campanha mudou. Atualize a lista.");
    }
    if (a.op === "duplicate") {
      const ref = randomUUID();
      const saved =
        await sql`insert into wa_campaign(id,organization_id,name,spec) select ${ref},organization_id,left(name,91)||' (cópia)',jsonb_set(spec,'{name}',to_jsonb(left(name,91)||' (cópia)')) from wa_campaign where id=${a.id} and organization_id=${org} returning id`;
      if (!saved.length) throw new CampaignError("Campanha indisponível.");
      return Response.json({ ok: true, draftId: ref });
    }
    if (a.op === "segment")
      await sql`insert into wa_campaign_segment(id,organization_id,name,filters) values(${randomUUID()},${org},${a.name},${JSON.stringify(a.filters)}::jsonb) on conflict(organization_id,name) do update set filters=excluded.filters`;
    if (a.op === "permission" && a.allowed && await consentStatus(org,a.phone) === false)
      throw new CampaignError("Este número solicitou descadastro. O envio continua bloqueado.");
    if (a.op === "permission")
      await sql`insert into wa_marketing_permission(organization_id,phone,allowed,source) values(${org},${a.phone},${a.allowed},${a.source}) on conflict(organization_id,phone) do update set allowed=excluded.allowed,source=excluded.source,changed_at=now() where not excluded.allowed or wa_marketing_permission.allowed`;
    if (a.op === "test") {
      const ref = await senderRef(org, a.spec.sender);
      const variant = a.variant ?? 1;
      const message = variant === 1 ? a.spec.first : a.spec.alternatives?.[variant - 2]?.message;
      if (!message) throw new CampaignError("Escolha uma variação disponível.");
      await validateContent(org, a.spec.sender, message);
      const r = (await candidates(org, a.spec.sender, emptySegment, undefined, undefined, sql, a.spec.reactivation)).find(
        (r) => r.phone === a.phone,
      );
      if (a.spec.reactivation && (!r?.allowed || r.reason))
        throw new CampaignError("O telefone de teste precisa atender às regras de autorização e inatividade da reativação.");
      if (!r || r.allowed === false)
        throw new CampaignError(
          "Selecione um telefone de teste cadastrado nessa conexão e sem descadastro.",
        );
      const conv = (await getOrCreateConversation(org, r.id)).id;
      await deliver(
        {
          org,
          conv,
          ref,
          job: randomUUID(),
          name: r.name,
          sender: a.spec.sender,
          lead: r.lead,
        },
        message,
      );
    }
    return Response.json({ ok: true });
  } catch (e) {
    return apiError(
      409,
      "campaign",
      e instanceof CampaignError
        ? e.message
        : "Operação sem confirmação. Confira o histórico antes de repetir.",
    );
  }
});
