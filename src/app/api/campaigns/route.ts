import { syncTemplates } from "@/server/whatsapp/templates";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { mismoOrigen } from "@/server/oauth/puerta";
import { getSql } from "@/lib/db";
import {
  campaign,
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
const actions = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("contacts"),
    sender: z.string().min(1).max(160),
    search: z.string().trim().max(150),
    page: z.number().int().min(0).max(100000),
    ids: contactIds.optional(),
  }),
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
  z.object({ op: z.literal("test"), spec: campaign, phone }),
]);
export const dynamic = "force-dynamic";
export const GET = withAuth(async (s, req: Request) => {
  const org = s.organizationId;
  if (!canConfigure(s.role) || !(await enabled(org)))
    return apiError(
      403,
      "forbidden",
      "Ative o módulo com uma conta administrativa.",
    );
  const q = new URL(req.url).searchParams,
    sql = getSql();
  if (q.has("id")) {
    const ref = id.safeParse(q.get("id"));
    if (!ref.success) return apiError(422, "invalid", "Campanha inválida.");
    const page = Math.max(0, Math.floor(Number(q.get("page")) || 0));
    const items =
      await sql`select j.name,j.phone,j.step,j.state,j.detail,j.replied,j.conversation_id,m.status receipt from wa_campaign_job j left join message m on m.id=j.message_id and m.organization_id=j.organization_id where j.organization_id=${org} and j.campaign_id=${ref.data} order by j.name,j.phone,j.step offset ${page * 50} limit 51`;
    return Response.json({ rows: items.slice(0, 50), more: items.length > 50 });
  }
  return Response.json(await overview(org));
});
export const POST = withAuth(async (s, req: Request) => {
  const org = s.organizationId;
  if (!mismoOrigen(req) || !canConfigure(s.role) || !(await enabled(org)))
    return apiError(403, "forbidden", "Ação indisponível.");
  const parsed = await parseBody(req, actions);
  if (!parsed.ok) return parsed.response;
  const a = parsed.data,
    sql = getSql();
  try {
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
        count: p.recipients.length,
        sample: p.recipients.slice(0, 5).map((r) => r.name),
        excluded: p.excluded,
        token: p.token,
      });
    }
    if (a.op === "launch") await launch(org, a.id, a.spec, a.token, a.date, a.revision);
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
    }
    if (a.op === "segment")
      await sql`insert into wa_campaign_segment(id,organization_id,name,filters) values(${randomUUID()},${org},${a.name},${JSON.stringify(a.filters)}::jsonb) on conflict(organization_id,name) do update set filters=excluded.filters`;
    if (a.op === "permission")
      await sql`insert into wa_marketing_permission(organization_id,phone,allowed,source) values(${org},${a.phone},${a.allowed},${a.source}) on conflict(organization_id,phone) do update set allowed=excluded.allowed,source=excluded.source,changed_at=now()`;
    if (a.op === "test") {
      const ref = await senderRef(org, a.spec.sender);
      await validateContent(org, a.spec.sender, a.spec.first);
      const r = (await candidates(org, a.spec.sender, emptySegment)).find(
        (r) => r.phone === a.phone,
      );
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
        a.spec.first,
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
