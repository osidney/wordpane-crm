import { getSql } from "@/lib/db";
import {
  defaultSupervisor,
  inScope,
  supervisorConfigSchema,
  type SupervisorConfig,
  type SupervisorStatus,
} from "@/lib/supervisor-config";
import { accounts, published } from "./team-store";
import { checkRateLimit } from "@/lib/rate-limit";
const units = (v: number) => Math.round(v * 10000);
export async function availableScope(org: string) {
  const { config } = await published(org);
  if (!config.enabled) return { agents: [], channels: [] };
  const channels = (await accounts(org))
    .filter(
      (c) =>
        c.allowed &&
        Object.hasOwn(config.channels, c.id) &&
        config.channels[c.id] !== "human",
    )
    .map((c) => c.id);
  return {
    channels,
    agents: config.agents.filter((a) => a.enabled).map((a) => a.id),
  };
}
export async function shouldPause(org: string, channel: string, agent: string) {
  const [row] =
    await getSql()`select config from supervisor_config where organization_id=${org}`;
  if (!row) return false;
  const config = supervisorConfigSchema.parse(row.config);
  return config.pause && inScope(config, channel, agent);
}
export async function supervisorStatus(org: string): Promise<SupervisorStatus> {
  const pg = getSql();
  const [r] =
    await pg`select config,revision,used,spent,usage_day=to_char(now() at time zone 'UTC','YYYY-MM-DD') as today from supervisor_config where organization_id=${org}`;
  const [stats] =
    await pg`select count(*) filter(where state='waiting')::int waiting,count(*) filter(where state='failed')::int failed,count(*) filter(where state='done')::int done from supervisor_queue where organization_id=${org}`;
  return {
    revision: r?.revision ?? 0,
    config: r ? supervisorConfigSchema.parse(r.config) : defaultSupervisor,
    stats: {
      waiting: stats!.waiting,
      failed: stats!.failed,
      done: stats!.done,
      used: r?.today ? r.used : 0,
      spent: r?.today ? r.spent / 10000 : 0,
    },
  };
}
export async function saveSupervisor(
  org: string,
  revision: number,
  config: SupervisorConfig,
) {
  const pg = getSql();
  return pg.begin(async (tx) => {
    const rows =
      revision === 0
        ? await tx`insert into supervisor_config(organization_id,revision,config) values(${org},1,${tx.json(config)}) on conflict do nothing returning revision`
        : await tx`update supervisor_config set config=${tx.json(config)},revision=revision+1 where organization_id=${org} and revision=${revision} returning revision`;
    if (!rows.length) return false;
    await tx`update supervisor_queue q set state='excluded' from agent_turn t where q.organization_id=${org} and t.organization_id=q.organization_id and t.id=q.turn_id and q.state='waiting' and not (t.agent=any(${tx.array(config.agents)}::text[]) and t.channel=any(${tx.array(config.channels)}::text[]))`;
    return true;
  });
}
async function claim(org: string) {
  const scope = await availableScope(org);
  if (!scope.agents.length || !scope.channels.length) return;
  return getSql().begin(async (tx) => {
    const [r] =
      await tx`select *,to_char(now() at time zone 'UTC','YYYY-MM-DD') as today from supervisor_config where organization_id=${org} and available_at<=now() for update skip locked`;
    if (!r) return;
    const c = supervisorConfigSchema.parse(r.config);
    const same = r.today === r.usage_day,
      used = (same ? r.used : 0) + 1,
      spent = (same ? r.spent : 0) + units(c.cost);
    if (!c.enabled || used > c.dailyLimit || spent > units(c.dailyBudget))
      return;
    const [job] =
      await tx`select q.turn_id,q.attempts from supervisor_queue q join agent_turn t on t.organization_id=q.organization_id and t.id=q.turn_id where q.organization_id=${org} and q.state='waiting' and q.ready_at<=now()
 and t.agent=any(${tx.array(c.agents.filter((a) => scope.agents.includes(a)))}::text[]) and t.channel=any(${tx.array(c.channels.filter((k) => scope.channels.includes(k)))}::text[])
 order by q.ready_at,q.turn_id limit 1 for update of q skip locked`;
    if (
      !job ||
      !checkRateLimit("audit-team:" + org, { max: 12, windowMs: 60000 }).allowed
    )
      return;
    // Reserve the estimated spend before calling the provider, even on a crash.
    await tx`update supervisor_config set usage_day=${r.today},used=${used},spent=${spent},available_at=now()+interval '90 seconds' where organization_id=${org}`;
    await tx`update supervisor_queue set attempts=attempts+1,ready_at=now()+interval '90 seconds' where organization_id=${org} and turn_id=${job.turn_id}`;
    return { id: job.turn_id as string, attempt: Number(job.attempts) + 1 };
  });
}
export async function processSupervisor() {
  const pg = getSql();
  const orgs =
    await pg`select organization_id from supervisor_config c where c.config->>'enabled'='true' and c.available_at<=now() and exists(select 1 from supervisor_queue q where q.organization_id=c.organization_id and q.state='waiting' and q.ready_at<=now()) order by available_at`;
  for (const { organization_id: org } of orgs) {
    const job = await claim(org);
    if (!job) continue;
    let success = false;
    try {
      const { auditTurn } = await import("./supervisor-audit");
      await auditTurn(org, job.id, true);
      success = true;
    } catch {
      /* Back off without logging customer data or provider errors. */
    }
    const state = success ? "done" : job.attempt >= 4 ? "failed" : "waiting";
    const delay = success ? 6 : Math.min(3600, 60 * 4 ** (job.attempt - 1));
    await pg.begin(async (tx) => {
      const [r] =
        await tx`select revision from supervisor_config where organization_id=${org} for update`;
      if (!r) return;
      const rows =
        await tx`update supervisor_queue set state=${state},ready_at=now()+${delay}*interval '1 second' where organization_id=${org} and turn_id=${job.id} and attempts=${job.attempt} and state='waiting' returning turn_id`;
      if (rows.length)
        await tx`update supervisor_config set available_at=now()+${delay}*interval '1 second' where organization_id=${org}`;
    });
  }
}
export function startSupervisor() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await processSupervisor();
    } catch {
      console.error("[supervisor] Falha ao processar fila de auditoria.");
    } finally {
      running = false;
    }
  }, 15000).unref();
}
