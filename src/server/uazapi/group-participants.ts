import { getSql } from "@/lib/db";
import { participantAddress, participantName, type GroupParticipant } from "@/lib/whatsapp-group-mentions";
import { uazRequest, type UazapiAccess } from "./client";

type Profile = Record<string, unknown>;

export function parseGroupParticipants(raw: unknown): GroupParticipant[] | null {
  if (!raw || typeof raw !== "object") return null;
  const group = raw as Profile;
  const roster = Array.isArray(group.Participants) ? group.Participants : [];
  const profiles = Array.isArray(group.participant_profiles) ? group.participant_profiles : [];
  if (!Array.isArray(group.Participants) && !Array.isArray(group.participant_profiles)) return null;
  const byAlias = new Map<string, GroupParticipant>();
  for (const value of [...roster, ...profiles]) {
    if (!value || typeof value !== "object") continue;
    const row = value as Profile;
    const ids = [row.PhoneNumber, row.pn, row.JID, row.jid, row.LID, row.lid]
      .map(participantAddress).filter((id): id is string => Boolean(id));
    if (!ids.length) continue;
    const existing = ids.map(id => byAlias.get(id)).filter((p): p is GroupParticipant => Boolean(p));
    const aliases = [...new Set([...ids, ...existing.flatMap(person => person.aliases)])];
    const id = aliases.find(alias => alias.endsWith("@s.whatsapp.net")) ?? aliases[0]!;
    const name = participantName(row.display_name ?? row.DisplayName) ?? participantName(row.name)
      ?? existing.find(person => person.name)?.name ?? participantName(row.username ?? row.Username);
    const participant = { id, aliases, name };
    for (const alias of aliases) byAlias.set(alias, participant);
  }
  return [...new Set(byAlias.values())];
}

const rosterCache = new Map<string, { expires: number; result: Promise<GroupParticipant[] | null> }>();

export function groupRoster(org: string, access: UazapiAccess, group: string) {
  const key = JSON.stringify([org, access.baseUrl, access.accountKey, access.instanceId, group]);
  const now = Date.now();
  const cached = rosterCache.get(key);
  if (cached && cached.expires > now) return cached.result;
  rosterCache.delete(key);
  const result = uazRequest(access, "/group/info", { groupjid: group }, 2 * 1024 * 1024, 6000)
    .then(parseGroupParticipants).catch(() => null);
  rosterCache.set(key, { expires: now + 45_000, result });
  if (rosterCache.size > 128) rosterCache.delete(rosterCache.keys().next().value!);
  return result;
}

export async function observedGroupNames(org: string, conversationId: string) {
  const senders = await getSql()<{ id: string; name: string }[]>`
    select distinct on (sender.id) sender.id, m.group_sender_name as name
    from message m cross join lateral unnest(m.group_sender_ids) sender(id)
    where m.organization_id=${org} and m.conversation_id=${conversationId} and m.group_sender_name is not null
      and m.group_sender_name <> 'Participante'
    order by sender.id, m.wa_timestamp desc nulls last, m.created_at desc, m.id desc
  `;
  return senders.filter(row => participantName(row.name));
}
