import { getSql } from "@/lib/db";
import { accounts, published } from "@/server/ai/team-store";
import { uazKey } from "@/lib/uaz-account";
import {
  emptyCare,
  type CareDirectory,
  type TurnSummary,
} from "@/lib/inbox-care";
import type { ConversationDto } from "@/lib/types";

// Recebe apenas conversas já filtradas pelo escopo do usuário. Nunca serializa a política ou os prompts.
export async function inboxCare(
  org: string,
  rows: ConversationDto[],
): Promise<CareDirectory> {
  const ids = rows.filter((c) => !c.group).map((c) => c.id);
  if (!ids.length) return emptyCare;
  const { config, revision } = await published(org);
  if (!revision) return emptyCare;
  const sql = getSql();
  const [channels, turns, recent] = await Promise.all([
    config.enabled ? accounts(org) : [],
    sql<
      (TurnSummary & {
        channel: string;
        id: string;
        identity: string;
        network: string;
      })[]
    >`
 select c.id,c.channel as network,p.wa_identity as identity,t.agent,t.state,t.channel,t.mode,coalesce(t.sent_at,t.created_at) as at,
 t.message_id=(select id from message where organization_id=c.organization_id and conversation_id=c.id and direction='in' order by created_at desc,id desc limit 1)
 and t.created_at>coalesce(c.last_team_out_at,'-infinity') as fresh
 from conversation c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
 join agent_profile a on a.organization_id=c.organization_id and a.enabled
 cross join lateral (select agent,state,channel,mode,created_at,sent_at,message_id from agent_turn where organization_id=c.organization_id and conversation_id=c.id and revision=${revision} order by created_at desc,id desc limit 1) t
 where c.organization_id=${org} and c.id=any(${sql.array(ids)}::text[]) and not p.ai_paused and p.archived_at is null and not c.is_test
 and not exists(select 1 from agent_incident i where i.organization_id=c.organization_id and i.conversation_id=c.id and i.paused and i.resolved_at is null)`,
    sql<
      {
        id: string;
        agent: string;
        label: string;
        previous: string | null;
        at: string;
      }[]
    >`
      select c.id,t.agent,t.label,prev.label as previous,t.sent_at as at from conversation c
      cross join lateral (select agent,label,sent_at,result->'routing'->>'previousTurn' prior from agent_turn
        where organization_id=c.organization_id and conversation_id=c.id and state='sent' and agent is not null
        order by sent_at desc limit 20) t
      left join agent_turn prev on prev.organization_id=c.organization_id and prev.id=t.prior
        and prev.conversation_id=c.id and prev.agent<>t.agent and prev.state in ('approved','sent')
      where c.organization_id=${org} and c.id=any(${sql.array(ids)}::text[]) order by t.sent_at desc`,
  ]);
  const visible = new Set([
    ...turns.map((t) => t.agent),
    ...recent.map((t) => t.agent),
  ]);
  const transfers: NonNullable<CareDirectory["transfers"]> =
    Object.create(null);
  for (const r of recent)
    if (r.previous && r.label)
      (transfers[r.id] ??= []).push({
        from: r.previous,
        to: r.label,
        at: r.at,
      });
  return {
    transfers,
    agents: Object.fromEntries(
      config.agents
        .filter((a) => visible.has(a.id))
        .map((a) => [
          a.id,
          {
            name: a.name,
            role: a.role,
            photo: a.policy?.photo,
            template: a.policy?.hidePortrait ? undefined : a.policy?.template,
            teams: config.groups
              ?.filter((g) => g.agents.includes(a.id))
              .map((g) => g.name),
          },
        ]),
    ),
    turns: Object.fromEntries(
      turns.flatMap(({ id, identity, network, channel, ...t }) => {
        const key = network === "whatsapp" ? "wa:" + uazKey(identity) : network;
        return channels.some(
          (a) => a.id === channel && a.key === key && a.allowed,
        )
          ? [[id, t]]
          : [];
      }),
    ),
  };
}
