import { graphInput } from "./team-graph-input";
import { getSql } from "@/lib/db";
import { eligibleAgent } from "@/lib/agent-team";
import { published, context } from "./team-store";

// The outbound message is already delivered. This single statement commits
// its terminal state and the timer together; replay cannot reset a deadline.
export async function scheduleWait(
  org: string,
  turn: string,
  minutes: number,
  followup: string,
  sentReply?: string,
): Promise<void> {
  if (
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 43200 ||
    !followup.trim() ||
    followup.length > 500
  )
    throw Error("Espera inválida.");
  const pg = getSql();
  await pg`with delivered as (
 update agent_turn set state='sent',sent_at=clock_timestamp(),result=result||jsonb_build_object('sentReply',${sentReply ?? null}::text),updated_at=now()
 where organization_id=${org} and id=${turn} and state='sending'
 returning *
 )
 insert into agent_wait(organization_id,turn_id,conversation_id,revision,due_at,followup)
 select organization_id,id,conversation_id,revision,updated_at + ${minutes}::int * interval '1 minute',${followup.trim()}
 from delivered where mode='auto' and agent is not null
 on conflict (organization_id,turn_id) do nothing`;
}

// No send, model call, proposal, or CRM write happens on expiry. The only
// effect is a review suggestion. Recheck pending reviews on later ticks too.
export async function refreshWait(org: string, turn: string) {
  const pg = getSql();
  const [r] = await pg`select w.due_at<=now() due,t.*,
 exists(select 1 from member mb join agent_team_version v on v.organization_id=mb.organization_id and v.actor=mb.user_id
    where mb.organization_id=t.organization_id and mb.role='owner' and not mb.team_invitation_pending and v.revision=t.revision) publisher,
 exists(select 1 from uazapi_credentials u where u.organization_id=t.organization_id
   and 'wa:'||u.account_key||':'||u.instance_id=t.channel and u.sync_policy->>'mode'='selective'
   and not exists(select 1 from uaz_sync_grant g join conversation c on c.contact_id=g.contact_id and c.organization_id=g.organization_id
     where g.organization_id=u.organization_id and g.account_key=u.account_key and c.id=t.conversation_id)) denied,
 w.state wait_state,t.state turn_state
 from agent_wait w join agent_turn t on t.organization_id=w.organization_id and t.id=w.turn_id and t.conversation_id=w.conversation_id and t.revision=w.revision
 where w.organization_id=${org} and w.turn_id=${turn} and w.state in ('waiting','review')`;
  if (!r) return;
  const { config, revision } = await published(org);
  const profile = config.agents.find((a) => a.id === r.agent);
  const current = await context(
    org,
    r.conversation_id,
    config.rules.some(
      (v) =>
        !!v.city ||
        v.graph?.nodes.some(
          (n) => n.type === "condition" && n.field === "city",
        ),
    ),
  );
  let reason = "";
  if (revision !== r.revision) reason = "A versão da equipe mudou.";
  else if (
    !r.publisher ||
    !profile?.enabled ||
    !profile.permissions.includes("followup")
  )
    reason = "Permissão de acompanhamento removida.";
  else if (!current?.live || !config.enabled || r.denied)
    reason = "Atendimento pausado, transferido ou indisponível.";
  else if (
    r.turn_state !== "sent" ||
    r.mode !== "auto" ||
    current.channel !== r.channel ||
    config.channels[current.channel] !== "auto"
  )
    reason = "Canal indisponível para automação.";
  else if (current.latest !== r.message_id)
    reason = "Nova mensagem do cliente.";
  else if (current.teamAt && current.teamAt >= r.created_at)
    reason = "A equipe assumiu o atendimento.";
  else if (current.stage !== r.stage) reason = "A etapa da negociação mudou.";
  else if (r.due && r.wait_state === "waiting") {
    const text = await graphInput(
      org,
      r.conversation_id,
      r.message_id,
      r.result?.graphInputs,
    );
    if (
      !eligibleAgent(config, { ...current, text }, r.agent, r.result?.graphRun)
    )
      reason = "Destino fora das condições do fluxo no vencimento.";
  }
  if (!reason && (!r.due || r.wait_state === "review")) return;
  // CAS is authoritative even if the reviewer clicked Cancel while we read
  // the configuration. A new inbound during the check invalidates promotion.
  const [changed] =
    await pg`update agent_wait w set state=${reason ? "cancelled" : "review"},
 reason=${reason || "Prazo atingido. Revise o retorno antes de responder."}, updated_at=now(), checked_at=now()
 where w.organization_id=${org} and w.turn_id=${turn} and w.state=${r.wait_state}
 and (${!!reason}::boolean or (
  w.due_at<=now() and not exists(select 1 from agent_team_version v where v.organization_id=w.organization_id and v.revision>w.revision)
  and exists(select 1 from conversation c join contact p on c.contact_id=p.id and c.organization_id=p.organization_id
   where c.id=w.conversation_id and c.organization_id=w.organization_id and c.ai_enabled and not crm_labels_human(c.organization_id,c.id) and c.handoff_at is null and not c.archived and not p.ai_paused and p.archived_at is null
   and (c.last_team_out_at is null or c.last_team_out_at<${r.created_at}))
  and (select m.id from message m where m.organization_id=w.organization_id and m.conversation_id=w.conversation_id and m.direction='in'
   order by m.created_at desc,m.id desc limit 1)=${r.message_id}))
 returning state`;
  return changed?.state as "cancelled" | "review" | undefined;
}

export async function processTeamWaits() {
  const pg = getSql();
  // Claim a small rotating batch. A crashed process loses the lease in 45s.
  const batch = await pg`with picked as (
 select organization_id,turn_id from agent_wait where state in ('waiting','review')
 and (checked_at<now()-interval '45 seconds' or (state='waiting' and due_at<=now() and checked_at<due_at))
 order by (state='waiting' and due_at<=now()) desc,checked_at,due_at limit 50 for update skip locked
 ) update agent_wait w set checked_at=now() from picked p where w.organization_id=p.organization_id and w.turn_id=p.turn_id
 returning w.organization_id,w.turn_id`;
  for (const row of batch) {
    try {
      await refreshWait(row.organization_id, row.turn_id);
    } catch (error) {
      console.error(
        "[agent-wait] Falha ao revisar espera.",
        error instanceof Error ? error.name : "",
      );
    }
  }
}

export function startTeamWaits() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await processTeamWaits();
    } catch (error) {
      console.error(
        "[agent-wait] Falha ao buscar esperas.",
        error instanceof Error ? error.name : "",
      );
    } finally {
      running = false;
    }
  }, 15000).unref();
}
