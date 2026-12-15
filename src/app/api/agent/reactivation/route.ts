import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { mismoOrigen } from "@/server/oauth/puerta";
import { getSql } from "@/lib/db";
import {
  reactivationAudience,
  type ReactivationPreview,
} from "@/lib/agent-reactivation";
import { draftCampaign, emptySegment, defaultCadence } from "@/lib/wa-campaign";
import {
  candidates,
  enabled,
  senders,
  senderRef,
  CampaignError,
} from "@/server/campaigns/service";
import { whatsappNumbers } from "@/server/inbox/whatsapp-number";

const denied = () =>
  apiError(
    403,
    "forbidden",
    "Ative Campanhas e confira suas permissões na caixa de entrada para criar uma reativação.",
  );
export const GET = withAuth(async (s) => {
  const org = s.organizationId;
  if (
    s.role !== "owner" ||
    !canUseModule(s, "campaigns", true) ||
    !canUseModule(s, "inbox") ||
    !(await enabled(org))
  )
    return denied();
  const [connections, stages] = await Promise.all([
    senders(org),
    getSql()`select p.id, f.name||' · '||p.name as name from pipeline_stage p join sales_funnel f on f.organization_id=p.organization_id and f.id=p.funnel_id where p.organization_id=${org} order by f.name,p.position`,
  ]);
  return Response.json(
    { connections, stages },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
const body = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("preview"), audience: reactivationAudience }),
  z.strictObject({
    op: z.literal("draft"),
    audience: reactivationAudience,
    token: z.string().length(64),
  }),
]);
export const POST = withAuth(async (s, req: Request) => {
  const org = s.organizationId;
  if (
    !mismoOrigen(req) ||
    s.role !== "owner" ||
    !canUseModule(s, "campaigns", true) ||
    !canUseModule(s, "inbox") ||
    !(await enabled(org))
  )
    return denied();
  const parsed = await parseBody(req, body);
  if (!parsed.ok) return parsed.response;
  const action = parsed.data,
    { sender, stage, service, idle, frequency } = action.audience;
  const sql = getSql(),
    filters = { ...emptySegment, stage, service },
    reactivation = { idle, frequency };
  try {
    const ref = await senderRef(org, sender);
    const rows = await candidates(
      org,
      sender,
      filters,
      undefined,
      undefined,
      sql,
      reactivation,
    );
    const seen = new Set<string>(),
      reasons: Record<string, number> = {};
    const selected = rows.filter((r) => {
      const key = whatsappNumbers(r.phone)[0]!;
      const reason = r.reason || (seen.has(key) ? "Telefone repetido" : "");
      if (reason) {
        reasons[reason] = (reasons[reason] ?? 0) + 1;
        return false;
      }
      seen.add(key);
      return true;
    });
    const token = createHash("sha256")
      .update(
        JSON.stringify([
          org,
          ref,
          action.audience,
          selected.map((r) => [r.id, r.phone, r.lead, r.name]),
        ]),
      )
      .digest("hex");
    if (action.op === "preview")
      return Response.json({
        eligible: selected.length,
        excluded: rows.length - selected.length,
        reasons,
        token,
        examples: selected.slice(0, 5).map((c) => c.name),
      } satisfies ReactivationPreview);
    if (!selected.length || token !== action.token)
      return apiError(
        409,
        "changed",
        "O público mudou. Atualize a prévia antes de prosseguir.",
      );
    const spec = draftCampaign.parse({
      name: "Reativação · " + idle + " dia(s) de inatividade",
      sender,
      reactivation,
      filters,
      cadence: defaultCadence,
      contactIds: selected.map((r) => r.id),
      first:
        sender === "meta"
          ? { kind: "meta", model: "", variables: [] }
          : { kind: "text", body: "", actions: false, booking: false },
      follow: null,
      hours: 24,
    });
    const id = randomUUID();
    await sql`insert into wa_campaign(organization_id,id,name,spec) values(${org},${id},${spec.name},${JSON.stringify(spec)}::text::jsonb)`;
    return Response.json({ id });
  } catch (e) {
    if (e instanceof CampaignError) return apiError(422, "sender", e.message);
    throw e;
  }
});
