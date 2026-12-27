import { scopeFindings } from "@/lib/mission-planning";
import type { TransactionSql } from "postgres";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import {
  missionCommand,
  missionPlan,
  missionPermission,
  missionTeams,
  type MissionCommand,
  type MissionPlan,
  type MissionState,
  type MissionDecision,
} from "@/lib/ai-missions";
import { type Finding, type Effect, policy } from "@/lib/management";
import { businessTimezone } from "@/server/analytics/period";
import { finishAutonomy, reserveAutonomy } from "../autonomy/gate";
import { diagnose } from "../management/diagnose";
import { notify, permitted } from "../management/engine";
import { execute, undo } from "../management/execute";
import {
  defaults,
  fingerprint,
  guard,
  log,
  plan,
  type Context,
} from "../management/store";
import { published } from "./team-store";

export class MissionError extends Error {
  constructor(
    message: string,
    readonly status = 409,
  ) {
    super(message);
  }
}
type Db = TransactionSql | ReturnType<typeof getSql>;
async function usage(db: Db, org: string, zone: string) {
  const [r] =
    await db`select coalesce(ceil(sum(coalesce(cost,estimate))*100),0) n from agent_usage_history where organization_id=${org} and created_at>=date_trunc('day',now() at time zone ${zone}) at time zone ${zone}`;
  return Number(r!.n);
}
async function load(
  { org, member }: Context,
  zone: string,
): Promise<MissionState> {
  const db = getSql();
  const [[control], rows, items, spendCents, [sales]] = await Promise.all([
    db`select paused from ai_mission_control where organization_id=${org}`,
    db`select m.*, (select count(*)::int from ai_mission_decision d where d.organization_id=m.organization_id and d.mission_id=m.id and d.state='done') completed from ai_mission m where organization_id=${org} and member_id=${member} order by created_at desc`,
    db`select d.* from ai_mission_decision d join ai_mission m on d.organization_id=m.organization_id and d.mission_id=m.id where d.organization_id=${org} and m.member_id=${member} order by (d.state='pending') desc,d.changed_at desc,d.id limit 300`,
    usage(db, org, zone),
    db`select count(*)::int won,coalesce(sum(l.amount_cents),0) revenue from lead l join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
 where l.organization_id=${org} and l.currency='BRL' and s.kind='won' and exists(
 select 1 from ai_mission_decision d join ai_mission m on d.organization_id=m.organization_id and d.mission_id=m.id
 join lead_stage_event e on e.organization_id=d.organization_id and e.lead_id=l.id and e.to_stage_kind='won' and not e.approximate and e.occurred_at>d.executed_at
 where d.organization_id=${org} and m.member_id=${member} and d.state='done' and d.finding->>'manager'='sales' and d.finding->>'source'=l.id)`,
  ]);
  return {
    paused: !!control?.paused,
    spendCents,
    won: sales!.won,
    revenueCents: Number(sales!.revenue),
    missions: rows.map((r) => ({
      ...missionPlan.parse(r.plan),
      id: r.id,
      revision: r.revision,
      active: r.active,
      completed: r.completed,
      created: new Date(r.created_at).toISOString(),
    })),
    decisions: items.map((r) => ({
      id: r.id,
      missionId: r.mission_id,
      state: r.state,
      agent: r.agent,
      reason: r.reason,
      created: new Date(r.created_at).toISOString(),
      title: r.finding.title,
      detail: r.finding.detail,
      href: r.finding.href,
      action: r.finding.action,
      reversible: r.state === "done" && r.effect?.reversible === "yes",
    })),
  };
}
async function feedback(db: Db, org: string) {
  const votes =
    await db`select manager||':'||(finding->>'code') key,sum(feedback)::int n from management_item where organization_id=${org} and feedback<>0 group by 1`;
  return Object.fromEntries(votes.map((r) => [r.key, r.n]));
}
function ranked(
  p: MissionPlan,
  items: Finding[],
  votes: Record<string, number>,
) {
  return plan(
    scopeFindings(p, items),
    [{ ...defaults(p.area), level: 4, goal: p.goal }],
    votes,
  );
}
function delegate(p: MissionPlan, f: Finding): MissionDecision {
  const team = missionTeams[p.area];
  const agent =
    (f.action === "followup" || f.severity === 3 ? team[1] : null) ?? team[0]!;
  const mode = missionPermission(p, f.action);
  return {
    id: fingerprint(f),
    missionId: "",
    agent,
    title: f.title,
    detail: f.detail,
    href: f.href,
    action: f.action,
    created: new Date().toISOString(),
    reversible: false,
    state: mode === "auto" ? "pending" : mode,
    reason: {
      observed:
        f.action === "review"
          ? "Revisão manual necessária."
          : "Somente observação.",
      blocked: "Ação bloqueada pela missão.",
      pending: "Aguardando sua aprovação.",
      auto: "Execução automática sujeita aos limites e às permissões.",
    }[mode],
  };
}
type Execution = {
  org: string;
  member: string;
  zone: string;
  missionId: string;
  id: string;
  p: MissionPlan;
  f: Finding;
  agent: string;
  automatic: boolean;
  managementPaused: boolean;
  team: Awaited<ReturnType<typeof published>>;
};
async function apply(
  tx: TransactionSql,
  x: Execution,
): Promise<{ reason: string; effect?: Effect }> {
  const { org, member, zone, missionId, id, p, f, automatic } = x;
  const [counts] =
    await tx`select count(*) filter(where state='done')::int completed,count(*) filter(where executed_at>=date_trunc('day',now() at time zone ${zone}) at time zone ${zone})::int used,
 extract(hour from clock_timestamp() at time zone ${zone})::int as hour,(clock_timestamp() at time zone ${zone})::date>${p.deadline}::date expired from ai_mission_decision where organization_id=${org} and mission_id=${missionId}`;
  if (!counts || counts.expired || counts.completed >= p.target)
    return { reason: "Prazo encerrado ou meta alcançada." };
  if (counts.hour < p.from || counts.hour >= p.until)
    return { reason: "Fora do horário da missão." };
  if (counts.used >= p.limit)
    return { reason: "Limite diário da missão atingido." };
  if (p.budget > 0 && (await usage(tx, org, zone)) >= p.budget)
    return { reason: "Teto diário de gastos de IA atingido." };
  const key = fingerprint(f);
  const [duplicate] =
    await tx`select 1 from ai_mission_decision where organization_id=${org} and fingerprint=${key} and state='done' union all select 1 from management_item where organization_id=${org} and fingerprint=${key} and (status in ('done','dismissed') or (status='resolved' and note<>'Não apareceu na última verificação.'))`;
  if (duplicate) return { reason: "Registro já tratado por outra rotina." };
  const [row] =
    await tx`select member_id,settings from management_policy where organization_id=${org} and manager=${p.area} for share`;
  let specialist = x.agent;
  if (row) {
    const rules = policy.parse(row.settings);
    if (
      x.managementPaused ||
      row.member_id !== member ||
      !permitted(rules, f, automatic)
    )
      return { reason: "Confira a autorização e a pausa do gestor da área." };
    const [used] =
      await tx`select count(*)::int n from management_log where organization_id=${org} and manager=${p.area} and executed and created_at>=date_trunc('day',now() at time zone ${zone}) at time zone ${zone}`;
    if (used!.n >= rules.limit)
      return { reason: "Limite diário do gestor atingido." };
    if (rules.agent) {
      const agent = x.team.config.agents.find(
        (a) => a.id === rules.agent && a.enabled,
      );
      if (
        !x.team.config.enabled ||
        !agent ||
        !agent.permissions.includes(
          f.action === "stage"
            ? "stage"
            : f.action === "assign"
              ? "history"
              : f.action === "followup"
                ? "followup"
                : "task",
        )
      )
        return {
          reason: "Confira o especialista publicado e suas permissões.",
        };
      specialist = agent.id;
      await tx`update ai_mission_decision set agent=${agent.name} where organization_id=${org} and id=${id}`;
    }
  }
  const gate = await reserveAutonomy({
    org,
    area: "management",
    agent: specialist,
    channel: p.area,
    action: f.action,
    reference: id,
    tx,
  });
  if (!gate.allowed) return { reason: gate.reason };
  const effect = await tx
    .savepoint((t) => execute(t, org, member, f, id))
    .catch(() => null);
  if (gate.ticket)
    await finishAutonomy(gate.ticket, effect ? "done" : "failed", tx);
  if (!effect)
    return {
      reason: "Confira as permissões, módulos ativos e o registro de origem.",
    };
  const reason = automatic
    ? "Execução automática."
    : "Aprovada pelo proprietário.";
  await tx`update ai_mission_decision set reason=${reason},state='done',effect=${JSON.stringify(effect)}::text::jsonb,changed_at=now(),executed_at=now() where organization_id=${org} and id=${id}`;
  // Os dois motores travam management_space enquanto aplicam efeitos.
  // O gestor não deve repetir uma ação que a missão já executou.
  await tx`insert into management_item(organization_id,manager,fingerprint,finding,status,note)
 values(${org},${p.area},${key},${JSON.stringify(f)}::text::jsonb,'resolved',${"Executada pela missão · " + p.goal})
 on conflict(organization_id,manager,fingerprint) do update
 set finding=excluded.finding,status='resolved',note=excluded.note,changed_at=now()`;
  await log(
    tx,
    { org, member },
    p.area,
    "Missão · " + reason + " " + f.title,
    undefined,
    true,
  );
  return { reason, effect };
}

async function scan(c: Context, zone: string, dueOnly = false) {
  const { org, member } = c,
    db = getSql();
  const [live, team, votes] = await Promise.all([
    diagnose(org, member),
    published(org),
    feedback(db, org),
  ]);
  const effects = await db.begin(async (tx) => {
    const space = await guard(tx, c);
    const [control] =
      await tx`select paused from ai_mission_control where organization_id=${org}`;
    if (control?.paused) return [];
    const executed: Effect[] = [];
    const missions =
      await tx`select * from ai_mission where organization_id=${org} and member_id=${member} and active and (not ${dueOnly}::boolean or next_at<=now()) order by next_at,id for update`;
    for (const m of missions) {
      const p = missionPlan.parse(m.plan);
      await tx`update ai_mission set next_at=now()+interval '15 minutes' where organization_id=${org} and id=${m.id}`;
      const [status] =
        await tx`select count(*) filter(where state='done')::int completed,(now() at time zone ${zone})::date>${p.deadline}::date expired,
 extract(hour from now() at time zone ${zone})::int as hour,count(*) filter(where executed_at>=date_trunc('day',now() at time zone ${zone}) at time zone ${zone})::int used from ai_mission_decision where organization_id=${org} and mission_id=${m.id}`;
      if (status && (status.expired || status.completed >= p.target)) {
        await tx`update ai_mission set next_at='infinity' where organization_id=${org} and id=${m.id}`;
        await tx`update ai_mission_decision set state='dismissed',changed_at=now(),reason='Prazo encerrado ou meta alcançada.' where organization_id=${org} and mission_id=${m.id} and state='pending'`;
        continue;
      }
      if (
        !status ||
        status.used >= p.limit ||
        status.hour < p.from ||
        status.hour >= p.until
      )
        continue;
      let remaining = Math.min(
        p.target - status.completed,
        p.limit - status.used,
      );
      for (const f of ranked(p, live, votes).slice(0, 40)) {
        const d = delegate(p, f);
        const [r] =
          await tx`insert into ai_mission_decision(organization_id,mission_id,revision,finding,fingerprint,agent,state,reason)
 values(${org},${m.id},${m.revision},${JSON.stringify(f)}::text::jsonb,${d.id},${d.agent},${d.state},${d.reason}) on conflict do nothing returning id`;
        if (!r || missionPermission(p, f.action) !== "auto") continue;
        const result = await apply(tx, {
          ...c,
          zone,
          missionId: m.id,
          id: r.id,
          p,
          f,
          agent: d.agent,
          automatic: true,
          managementPaused: space.paused,
          team,
        });
        if (result.effect) {
          executed.push(result.effect);
          if (--remaining === 0) break;
        } else
          await tx`update ai_mission_decision set reason=${result.reason} where organization_id=${org} and id=${r.id}`;
      }
    }
    return executed;
  });
  for (const e of effects) notify(org, e);
}

async function mutate(c: Context, zone: string, q: MissionCommand) {
  const { org, member } = c,
    db = getSql();
  const live = q.op === "approve" ? await diagnose(org, member) : [];
  const team = q.op === "approve" ? await published(org) : null;
  const effect = await db.begin(async (tx) => {
    const space = await guard(tx, c);
    if (q.op === "pause") {
      await tx`insert into ai_mission_control(organization_id,paused) values(${org},${q.paused}) on conflict(organization_id) do update set paused=excluded.paused`;
      await log(
        tx,
        c,
        "director",
        q.paused ? "Missões pausadas" : "Missões retomadas",
      );
      return;
    }
    if (q.op === "create" || q.op === "update") {
      const [valid] =
        await tx`select ${q.plan.deadline}::date>=(now() at time zone ${zone})::date valid`;
      if (!valid?.valid)
        throw new MissionError("Escolha um prazo a partir de hoje.", 400);
      if (q.op === "create") {
        const [count] =
          await tx`select count(*)::int n from ai_mission where organization_id=${org} and member_id=${member} and active`;
        if (count!.n >= 30)
          throw new MissionError(
            "Pause uma das 30 missões ativas antes de criar outra.",
          );
        await tx`insert into ai_mission(organization_id,member_id,plan) values(${org},${member},${JSON.stringify(q.plan)}::text::jsonb)`;
      } else {
        const [updated] =
          await tx`update ai_mission set plan=${JSON.stringify(q.plan)}::text::jsonb,revision=revision+1,next_at=now() where organization_id=${org} and member_id=${member} and id=${q.id} and revision=${q.revision} returning id`;
        if (!updated)
          throw new MissionError(
            "Missão alterada ou indisponível. Atualize a página.",
          );
        await tx`update ai_mission_decision set state='dismissed',reason='Plano alterado.',changed_at=now() where organization_id=${org} and mission_id=${q.id} and state='pending'`;
      }
      await log(
        tx,
        c,
        q.plan.area,
        (q.op === "create" ? "Missão criada · " : "Missão revisada · ") +
          q.plan.goal,
      );
      return;
    }
    if (q.op === "toggle") {
      if (q.active) {
        const [count] =
          await tx`select count(*)::int n from ai_mission where organization_id=${org} and member_id=${member} and active and id<>${q.id}`;
        if (count!.n >= 30)
          throw new MissionError(
            "Pause uma das 30 missões ativas antes de ativar outra.",
          );
      }
      const [m] =
        await tx`update ai_mission set active=${q.active},next_at=now(),revision=revision+1 where organization_id=${org} and member_id=${member} and id=${q.id} and revision=${q.revision} returning plan`;
      if (!m)
        throw new MissionError(
          "Missão alterada ou indisponível. Atualize a página.",
        );
      await tx`update ai_mission_decision d set revision=revision+1 where organization_id=${org} and mission_id=${q.id} and revision=${q.revision}`;
      await log(
        tx,
        c,
        m.plan.area,
        (q.active ? "Missão retomada · " : "Missão pausada · ") + m.plan.goal,
      );
      return;
    }
    if (!("id" in q)) throw new MissionError("Operação inválida.", 400);
    const [d] =
      await tx`select d.*,m.active,m.plan,m.revision current_revision from ai_mission_decision d join ai_mission m on d.organization_id=m.organization_id and d.mission_id=m.id where d.organization_id=${org} and m.member_id=${member} and d.id=${q.id} for update`;
    if (!d) throw new MissionError("Decisão não encontrada.", 404);
    const p = missionPlan.parse(d.plan);
    if (q.op === "undo") {
      if (d.state !== "done" || d.effect?.reversible !== "yes")
        throw new MissionError("Esta ação não permite reversão.");
      try {
        await undo(tx, org, member, d.effect);
      } catch {
        throw new MissionError(
          "Confira se o registro foi alterado após a execução.",
        );
      }
      await tx`update ai_mission_decision set state='undone',changed_at=now(),reason='Ação desfeita pelo proprietário.' where organization_id=${org} and id=${d.id}`;
      await tx`update management_item set status='undone',note='Desfeita na central de missões.',changed_at=now()
 where organization_id=${org} and manager=${d.finding.manager} and fingerprint=${d.fingerprint} and status='resolved'`;
      await tx`update ai_mission set next_at=now() where organization_id=${org} and id=${d.mission_id}`;
      await log(
        tx,
        c,
        d.finding.manager,
        "Missão desfeita · " + d.finding.title,
      );
      return d.effect as Effect;
    }
    if (d.state !== "pending" || d.revision !== d.current_revision)
      throw new MissionError("A decisão já foi tratada ou alterada.");
    if (q.op === "dismiss") {
      await tx`update ai_mission_decision set state='dismissed',changed_at=now(),reason='Dispensada pelo proprietário.' where organization_id=${org} and id=${d.id}`;
      await log(tx, c, p.area, "Decisão dispensada · " + d.finding.title);
      return;
    }
    const [control] =
      await tx`select paused from ai_mission_control where organization_id=${org}`;
    if (!d.active || control?.paused || !team)
      throw new MissionError("A missão está pausada.");
    const f = scopeFindings(p, live).find(
      (item) => item.manager === p.area && fingerprint(item) === d.fingerprint,
    );
    if (
      !f ||
      f.title !== d.finding.title ||
      f.detail !== d.finding.detail ||
      !["pending", "auto"].includes(missionPermission(p, f.action))
    )
      throw new MissionError(
        "O registro mudou. Dispense a decisão e revise a missão.",
      );
    const result = await apply(tx, {
      ...c,
      zone,
      missionId: d.mission_id,
      id: d.id,
      p,
      f,
      agent: d.agent,
      automatic: false,
      managementPaused: space.paused,
      team,
    });
    if (!result.effect) throw new MissionError(result.reason);
    return result.effect;
  });
  notify(org, effect);
}
export async function runMission(
  s: SessionContext,
  command: MissionCommand,
): Promise<MissionState> {
  const q = missionCommand.parse(command),
    org = s.organizationId;
  if (s.role !== "owner")
    throw new MissionError(
      "Apenas o proprietário pode acessar as missões.",
      403,
    );
  const [owner] =
    await getSql()`select id from member where organization_id=${org} and user_id=${s.userId} and role='owner' and not team_invitation_pending`;
  if (!owner) throw new MissionError("Acesso indisponível.", 403);
  const c = { org, member: owner.id },
    zone = await businessTimezone(org);
  if (q.op === "preview")
    return {
      ...(await load(c, zone)),
      preview: ranked(
        q.plan,
        await diagnose(org, c.member),
        await feedback(getSql(), org),
      )
        .slice(0, 40)
        .map((f) => delegate(q.plan, f)),
    };
  if (q.op === "scan") await scan(c, zone);
  else if (q.op !== "load") await mutate(c, zone, q);
  return load(c, zone);
}

export async function processMissions(): Promise<void> {
  const db = getSql();
  const due =
    await db`select m.organization_id,m.member_id from ai_mission m join member u on u.organization_id=m.organization_id and u.id=m.member_id and u.role='owner' and not u.team_invitation_pending
 left join ai_mission_control c on c.organization_id=m.organization_id
 where m.active and m.next_at<=now() and not coalesce(c.paused,false)
 group by m.organization_id,m.member_id order by min(m.next_at) limit 10`;
  for (const r of due) {
    const c = { org: r.organization_id, member: r.member_id };
    try {
      await scan(c, await businessTimezone(c.org), true);
    } catch {
      console.warn(
        "Não foi possível processar as missões. Nova tentativa em cinco minutos.",
      );
      await db`update ai_mission set next_at=now()+interval '5 minutes' where organization_id=${c.org} and member_id=${c.member} and active and next_at<=now()`;
    }
  }
}
