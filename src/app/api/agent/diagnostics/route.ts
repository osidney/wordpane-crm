import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { getSql } from "@/lib/db";
import { configSchema } from "@/lib/agent-team";
import { diagnose, type Facts } from "@/lib/agent-diagnostics";
import { accounts } from "@/server/ai/team-store";
import { vistaAjustesIa } from "@/server/ai/settings";
import { audioSettingsView } from "@/server/ai/audio-credentials";
import { storedVoice } from "@/server/ai/voice-provider";
import { criticalPassed } from "@/server/ai/team-critical";
import { passed } from "@/server/ai/team-grade";
import { calendarModuleActive } from "@/server/agenda/module-active";
import { getSettings } from "@/server/agenda/settings";
import { asaasEnabled } from "@/server/asaas/access";
import { enabledVerticals } from "@/server/verticals/access";

const schema = z.object({
  config: configSchema,
  revision: z.int().nonnegative(),
  certificates: z.record(z.string(), z.string().max(1024)).optional(),
  criticalToken: z.string().max(1024).optional(),
});

export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Apenas o proprietário pode consultar o diagnóstico.",
    );
  const input = await parseBody(req, schema);
  if (!input.ok) return input.response;
  const { config, revision, certificates, criticalToken } = input.data;
  const org = s.organizationId;
  const sql = getSql();
  const [
    ai,
    audio,
    voice,
    list,
    calendar,
    modules,
    sources,
    [info],
    members,
    stages,
  ] = await Promise.all([
    vistaAjustesIa(org),
    audioSettingsView(org),
    storedVoice(org),
    accounts(org),
    getSettings(org),
    enabledVerticals(org),
    sql<
      Facts["sources"]
    >`select scope,target,count(*)::int total from agent_knowledge where organization_id=${org} and active group by scope,target`,
    sql<
      {
        elo: boolean;
        move: boolean;
        charges: boolean;
        entries: number;
        asaas: boolean;
        google: boolean;
        zoom: boolean;
        revision: number;
      }[]
    >`select
   exists(select 1 from agent_profile where organization_id=${org} and enabled) elo,
   exists(select 1 from agent_profile where organization_id=${org} and (tools is null or tools @> '["cobrar"]'::jsonb)) charges,
   exists(select 1 from agent_profile where organization_id=${org} and (tools is null or tools @> '["etapa"]'::jsonb)) move,
   (select count(*)::int from kb_entry where organization_id=${org}) entries,
   exists(select 1 from asaas_connection where organization_id=${org} and active) asaas,
   exists(select 1 from google_credentials where organization_id=${org} and status='connected') google,
   exists(select 1 from zoom_credentials where organization_id=${org} and status='connected') zoom,
   coalesce((select max(revision) from agent_team_version where organization_id=${org}),0)::int revision`,
    sql<{ id: string }[]>`select id from member where organization_id=${org}`,
    sql<
      Facts["stages"]
    >`select s.id,s.funnel_id funnel,s.position,f.ai_mode mode,
        f.ai_rules @> jsonb_build_array(jsonb_build_object('stageId',s.id)) permitted from pipeline_stage s
        join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id
        where s.organization_id=${org} and s.kind='open'`,
  ]);
  if (!info || info.revision !== revision)
    return apiError(409, "stale", "Há uma versão mais recente da central.");
  const connector = calendar.connector;
  const report = diagnose(config, {
    ...info,
    asaas: asaasEnabled() && info.asaas,
    provider: ai.activa
      ? ai.origen === "env"
        ? "OpenRouter"
        : (ai.credencial?.proveedor ?? "")
      : "",
    model: ai.activa
      ? ((ai.origen === "env"
          ? ai.respaldoEntorno?.modelo
          : ai.credencial?.modelo) ?? "")
      : "",
    voice:
      (voice?.key||voice?.settings.connection) && voice.settings.model && voice.settings.voiceId
        ? voice.settings.mode
        : "off",
    transcript: audio.transcript && !!audio.credentials[audio.speechProvider],
    accounts: list,
    stages,
    modules,
    sources,
    calendar: {
      name:
        connector === "google"
          ? "Google Calendar"
          : connector === "zoom"
            ? "Zoom"
            : "Agenda interna",
      ok:
        await calendarModuleActive(org) &&
        Object.values(calendar.weeklyHours).some((slots) => slots?.length) &&
        (connector === "enlace-fijo" || info[connector]),
      notice: calendar.minNoticeHours,
      hosts: members.map((m) => m.id),
    },
    critical: criticalPassed(org, revision, config, criticalToken),
    graded: config.agents
      .filter((a) => passed(org, a, certificates?.[a.id]))
      .map((a) => a.id),
  });
  return Response.json(
    {
      ...report,
      revision,
      simulator: process.env.WORDPANE_LOCAL_SIMULATOR === "1",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
