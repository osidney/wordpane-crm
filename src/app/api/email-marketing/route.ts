import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { mismoOrigen } from "@/server/oauth/puerta";
import { hasEmailMarketing, marketingPermissions, salesAccess } from "@/server/email-marketing/access";
import { mayManageJourneys } from "@/server/email-marketing/journey";
import { AudienceError, audienceIndex } from "@/server/email-marketing/audience";
import {
  mailSettings,
  saveConfig,
  rotateCallback,
  MarketingError,
  sendEmail,
  configInput,
  checkDomain,
} from "@/server/email-marketing/sender";
import { specSchema, version } from "@/lib/email-marketing/campaign";
import { emailBlocksSchema, validateEmailContent } from "@/lib/email-marketing/blocks";
import { saveDraft, review, launch, control, selectWinner } from "@/server/email-marketing/queue";
import { reports } from "@/server/email-marketing/reports";

const json = (value: unknown) => Response.json(value, { headers: { "Cache-Control": "private,no-store" } });
const deny = () => apiError(403, "permission", "Seu perfil não permite esta ação de e-mail marketing.");
const missing = () => apiError(404, "missing", "Registro indisponível.");
const id = z.uuid(),
  revision = z.int().positive(),
  variant = z.int().min(0).max(2);
const command = z.discriminatedUnion("op", [
  z.object({ op: z.literal("save"), id: id.optional(), revision: revision.optional(), spec: specSchema }),
  z.object({ op: z.literal("review"), spec: specSchema, exclusions: z.boolean().optional() }),
  z.object({ op: z.literal("test"), spec: specSchema, variant, id: id.optional(), revision: revision.optional() }),
  z.object({
    op: z.literal("launch"),
    spec: specSchema,
    id,
    revision,
    date: z.iso.datetime().nullable(),
    token: z.string().length(64),
  }),
  z.object({ op: z.enum(["pause", "resume", "duplicate", "deleteTemplate"]), id }),
  z.object({ op: z.literal("winner"), id, variant }),
  z.object({
    op: z.literal("template"),
    kind: z.enum(["block", "template"]),
    name: z.string().trim().min(1).max(100),
    blocks: emailBlocksSchema.min(1),
  }),
  z.object({ op: z.literal("configure"), config: configInput }),
  z.object({ op: z.enum(["dns", "rotate"]) }),
]);

export const GET = withAuth(async (s, req: Request) => {
  if (!(await hasEmailMarketing(s))) return deny();
  const org = s.organizationId,
    sql = getSql(),
    permissions = marketingPermissions(s),
    q = new URL(req.url).searchParams;
  if (q.has("id")) {
    const [row] =
      await sql`select id,spec,revision from email_marketing_campaigns where organization_id=${org} and id=${q.get("id")!} and state='draft'`;
    return row ? json(row) : missing();
  }
  if (q.has("history")) {
    if (!permissions.analyze) return deny();
    const page = Math.min(99999, Math.max(0, Number.parseInt(q.get("page") ?? "0") || 0));
    const rows =
      await sql`select name,email,variant,state,sent_at as sent,opened_at as opened,clicked_at as clicked,
   detail,delivered_at as delivered,unsubscribed_at as unsubscribed from email_marketing_jobs where organization_id=${org}
   and campaign_id=${q.get("history")!} order by created_at,id limit 21 offset ${page * 20}`;
    return json({ rows: rows.slice(0, 20), more: rows.length > 20 });
  }
  const [stats, settings, templates, { lists }] = await Promise.all([
    reports(org, salesAccess(s), permissions.analyze),
    mailSettings(org),
    sql`select id,name,blocks,kind from email_marketing_templates where organization_id=${org} order by created_at desc`,
    audienceIndex(org),
  ]);
  return json({
    ...stats,
    settings,
    templates,
    lists,
    canConfigure: permissions.configure,
    canAutomate: mayManageJourneys(s),
  });
});
export const POST = withAuth(async (s, req: Request) => {
  if (!mismoOrigen(req) || !(await hasEmailMarketing(s))) return deny();
  const data = await parseBody(req, command);
  if (!data.ok) return data.response;
  const q = data.data,
    org = s.organizationId,
    user = s.userId,
    sql = getSql();
  const { create, edit, send, configure } = marketingPermissions(s);
  const allowed = {
    save: q.op === "save" && q.id ? edit : create,
    review: create || edit || send,
    duplicate: create,
    template: create,
    deleteTemplate: edit,
    test: send,
    launch: send,
    pause: send,
    resume: send,
    winner: send,
    configure,
    rotate: configure,
    dns: configure,
  } satisfies Record<typeof q.op, boolean>;
  if (!allowed[q.op]) return deny();
  if ("spec" in q && q.spec.metric === "sales" && q.spec.mode !== "none" && !salesAccess(s)) return deny();
  try {
    switch (q.op) {
      case "save":
        return json(await saveDraft(org, user, q.spec, q.id, q.revision));
      case "review":
        return json((await review(org, q.spec, q.exclusions)).summary);
      case "launch":
        return json(await launch(org, user, q.id, q.revision, q.spec, q.token, q.date));
      case "pause":
      case "resume":
      case "duplicate":
        return json(await control(org, user, q.id, q.op));
      case "winner":
        return json(await selectWinner(org, q.id, q.variant));
      case "template": {
        if (q.kind === "block" && q.blocks.length !== 1)
          throw new MarketingError("Selecione um único bloco.");
        const [item] =
          await sql`insert into email_marketing_templates(organization_id,created_by,name,kind,blocks)
     values(${org},${user},${q.name},${q.kind},${JSON.stringify(q.blocks)}::text::jsonb) returning id,name,kind,blocks`;
        return json(item);
      }
      case "deleteTemplate": {
        const [item] =
          await sql`delete from email_marketing_templates t where organization_id=${org} and id=${q.id}
     and not exists(select 1 from email_marketing_journeys j where j.organization_id=t.organization_id and j.config->>'templateId'=t.id)
     returning id`;
        if (!item)
          throw new MarketingError(
            "Modelo indisponível ou vinculado a uma automação. Altere o fluxo primeiro.",
          );
        return json(item);
      }
      case "configure":
        await saveConfig(org, q.config);
        return json(await mailSettings(org));
      case "rotate":
        return json({ token: await rotateCallback(org) });
      case "dns": {
        if (!checkRateLimit("email-dns:" + org, { max: 10, windowMs: 60000 }).allowed)
          return apiError(429, "limit", "Aguarde um minuto.");
        return json(await checkDomain(org));
      }
      case "test": {
        if (!create && !edit) {
          if (!q.id || !q.revision) return deny();
          const [saved] = await sql`select 1 from email_marketing_campaigns where organization_id=${org}
            and id=${q.id} and state='draft' and revision=${q.revision} and spec=${JSON.stringify(q.spec)}::text::jsonb`;
          if (!saved) return deny();
        }
        if (!checkRateLimit("email-test:" + org, { max: 10, windowMs: 60000 }).allowed)
          return apiError(429, "limit", "Aguarde um minuto antes de outro teste.");
        const [me] = await sql<
          { name: string; email: string }[]
        >`select u.email,u.name from "user" u join member m on m.user_id=u.id
      where u.id=${user} and m.organization_id=${org} and not m.team_invitation_pending`;
        if (!me || !z.email().safeParse(me.email).success) return deny();
        const settings = await mailSettings(org),
          v = version(q.spec, q.variant);
        if (!settings.smtp || !v.subject)
          throw new MarketingError("Configure o remetente e o assunto antes do teste.");
        const error = validateEmailContent(v.blocks);
        if (error) throw new MarketingError(error);
        const ok = await sendEmail(org, settings, me, { ...v, preheader: q.spec.preheader }).catch(
          () => false,
        );
        return ok
          ? json({ ok })
          : apiError(422, "smtp", "Falha no teste. Confira a conexão SMTP e o remetente.");
      }
    }
  } catch (err) {
    if (err instanceof MarketingError || err instanceof AudienceError)
      return apiError(422, "campaign", err.message);
    return apiError(
      500,
      "campaign",
      "Não foi possível concluir a operação. Confira os dados e tente novamente.",
    );
  }
  return deny();
});
