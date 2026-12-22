import { published } from "./team-store";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { voiceKey } from "./voice-provider";

import { inspectRemote, pilotDirectory, pilotPrompt } from "./voice-readiness";

export const pilotCheck = z
  .object({
    id: z.uuid(),
    specialist: z.string().min(1).max(160),
    revision: z.int().positive(),
  })
  .strict();

export const pilotCommand = z
  .object({
    ...pilotCheck.shape,
    teamReady: z.literal(true),
    attempt: z.uuid(),
    confirmed: z.literal(true),
    destination: z.string().regex(/^\+[1-9]\d{7,14}$/),
  })
  .strict();

export function pilotConfig(id: string) {
  if (
    process.env.WORDPANE_LOCAL_SIMULATOR === "1" ||
    process.env.ELEVENLABS_LOCAL_MOCK === "1"
  )
    return null;
  const settings = z
    .tuple([
      z.uuid(),
      z.string().regex(/^[\w-]{1,160}$/),
      pilotCommand.shape.destination,
      pilotCommand.shape.destination,
    ])
    .safeParse(process.env.CRM_VOICE_PILOT?.split(","));
  if (
    !settings.success ||
    settings.data[0] !== id ||
    settings.data[2] === settings.data[3]
  )
    return null;
  const sipOrigin = process.env.CRM_VOICE_PILOT_SIP_ORIGIN;
  if (sipOrigin && !pilotCommand.shape.destination.safeParse(sipOrigin).success)
    return null;
  return {
    sipOrigin,
    from: settings.data[1],
    to: settings.data[2],
    transfer: settings.data[3],
  };
}

export async function pilotStatus(org: string, id: string) {
  const config = pilotConfig(id);
  if (!config) return null;
  const [last] =
    await getSql()`select t.state,t.created_at,t.specialist_revision,
 (select a->>'name' from agent_team_version v, lateral jsonb_array_elements(v.config->'agents') a
 where v.organization_id=t.organization_id and v.revision=t.specialist_revision and a->>'id'=t.specialist_id limit 1) specialist_name,exists(select 1 from crm_agent_call c where c.organization_id=t.organization_id and c.remote_id=t.remote_id) received
 from crm_voice_pilot t where t.organization_id=${org} and t.connector_id=${id} order by t.created_at desc limit 1`;
  return {
    sip: !!config.sipOrigin,
    destination: config.to,
    transferEnd: config.transfer.slice(-4),
    ...(await pilotDirectory(org)),
    state: last?.received ? "received" : last?.state,
    at: last?.created_at,
    lastSpecialist: last?.specialist_name,
    lastRevision: last?.specialist_revision,
  };
}

export async function preflight(org: string, cmd: z.infer<typeof pilotCheck>) {
  const cfg = pilotConfig(cmd.id);
  if (!cfg) return "blocked";
  const [connector] =
    await getSql()`select agent_id from crm_call_connector where organization_id=${org} and id=${cmd.id} and enabled`;
  if (!connector) return "blocked";
  const directory = await pilotDirectory(org);
  if (
    cmd.revision !== directory.revision ||
    !directory.specialists.some((a) => a.id === cmd.specialist)
  )
    return "stale";
  const publishedTeam = await published(org);
  const profile = publishedTeam.config.agents.find(
    (a) => a.id === cmd.specialist,
  );
  if (!profile || publishedTeam.revision !== cmd.revision) return "stale";
  const key = await voiceKey(org).catch(() => null);
  if (!key) return "missing";
  const checks = await inspectRemote(
    key,
    connector.agent_id,
    cfg.from,
    cfg.transfer,
    cfg.to,
    pilotPrompt(profile),
    cfg.sipOrigin,
  );
  return { checks, agentId: connector.agent_id as string, key };
}

export async function requestPilot(
  org: string,
  user: string,
  cmd: z.infer<typeof pilotCommand>,
) {
  const cfg = pilotConfig(cmd.id);
  if (!cfg || cfg.to !== cmd.destination) return "blocked";
  const sql = getSql();
  const verification = await preflight(org, cmd);
  if (typeof verification === "string") return verification;
  if (!verification.checks.ready) return "notready";
  const { key } = verification;
  const agent = await sql.begin(async (tx) => {
    await tx`select id from organization where id=${org} for update`;
    const [version] =
      await tx`select max(revision) as rev from agent_team_version where organization_id=${org}`;
    if (version?.rev !== cmd.revision) return null;
    const [connector] =
      await tx`select agent_id from crm_call_connector where organization_id=${org} and id=${cmd.id} and enabled for update`;
    if (!connector || connector.agent_id !== verification.agentId) return null;
    const [claim] =
      await tx`insert into crm_voice_pilot(organization_id,id,connector_id,actor,state,specialist_id,specialist_revision)
 select ${org},${cmd.attempt},${cmd.id},${user},'pending',${cmd.specialist},${cmd.revision}
 where not exists(select 1 from crm_voice_pilot where organization_id=${org} and connector_id=${cmd.id} and created_at>now()-interval '5 minutes')
 on conflict do nothing returning id`;
    return claim ? String(connector.agent_id) : null;
  });
  if (!agent) return "blocked";
  let state = "unknown",
    remote: string | null = null;
  try {
    const r = await fetch(
      "https://api.elevenlabs.io/v1/convai/" +
        (cfg.sipOrigin ? "sip-trunk" : "twilio") +
        "/outbound-call",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(18000),
        headers: { "Content-Type": "application/json", "xi-api-key": key },
        body: JSON.stringify({
          agent_id: agent,
          agent_phone_number_id: cfg.from,
          to_number: cfg.to,
          ...(cfg.sipOrigin ? {} : { call_recording_enabled: false }),
        }),
      },
    );
    if (r.ok) {
      const data = z
        .object({
          success: z.boolean(),
          conversation_id: z.string().min(1).max(256).nullish(),
        })
        .parse(await r.json());
      state = data.success ? "accepted" : "rejected";
      if (data.success) remote = data.conversation_id ?? null;
    } else if ([400, 401, 403, 404, 422, 429].includes(r.status))
      state = "rejected";
  } catch {
    /* A resposta pode ter se perdido após a discagem. Não repetir. */
  }
  await sql`update crm_voice_pilot set state=${state},remote_id=${remote} where id=${cmd.attempt} and organization_id=${org}`;
  return state;
}
