import { createHash } from "node:crypto";
import { getSql } from "@/lib/db";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { redactLearning } from "@/lib/agent-learning";

export async function collectLearning(
  org: string,
  turn: string,
  user: string,
  reason: string,
  correction = "",
  original?: string,
  recommendation?: string,
) {
  const pg = getSql();
  const [r] =
    await pg`select t.agent,t.revision,t.result->>'reply' as original,m.text,p.name from agent_turn t
 join message m on m.organization_id=t.organization_id and m.conversation_id=t.conversation_id and m.id=t.message_id and m.direction='in'
 join conversation c on c.organization_id=t.organization_id and c.id=t.conversation_id
 join contact p on p.organization_id=t.organization_id and p.id=c.contact_id
 where t.organization_id=${org} and t.id=${turn} and t.agent is not null and not c.is_test
 and (t.state in ('failed','human','observed','sent','rejected') or (t.state='pending' and ${!!recommendation}::boolean)) and (t.state='sent' or ${!correction}::boolean)`;
  if (!r) return false;
  const clean = (v?: string) => redactLearning(v ?? "", r.name ?? "");
  const question = clean(r.text);
  const normalized = question
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
  const hash = createHash("sha256")
    .update(org + "|" + (normalized || turn))
    .digest("hex");
  const content = encryptSecret(
    JSON.stringify({
      question,
      correction: clean(recommendation ?? correction),
      original: clean(original ?? r.original),
      reason: clean(reason),
    }),
  );
  const [added] =
    await pg`insert into agent_learning(organization_id,turn_id,agent,revision,source,fingerprint,content,author)
 values (${org},${turn},${r.agent},${r.revision},${correction ? "correction" : "question"},${hash},${JSON.stringify(content)}::text::jsonb,${user})
 on conflict (organization_id,turn_id) do nothing returning turn_id`;
  return !!added;
}

export async function listLearning(
  org: string,
  state: string,
  agent: string,
  offset: number,
) {
  const rows =
    await getSql()`select l.turn_id,l.agent,l.source,l.state,l.revision,l.created_at,l.content,l.trail,
 (count(*) over(partition by l.agent,l.fingerprint))::int repeats
 from agent_learning l where l.organization_id=${org} and l.state=${state} and (${agent}='' or l.agent=${agent})
 order by repeats desc,l.agent,l.fingerprint,l.created_at desc,l.turn_id limit 11 offset ${offset}`;
  return rows.map(({ content, trail, ...row }) => ({
    ...row,
    ...JSON.parse(decryptSecret(content)),
    trail: trail.map(
      (event: { content: Parameters<typeof decryptSecret>[0] }) =>
        JSON.parse(decryptSecret(event.content)),
    ),
  }));
}

export async function reviewLearning(
  org: string,
  turn: string,
  actor: string,
  state: "approved" | "rejected" | "reverted",
  reason: string,
  text: string,
  revision: number,
  userId: string,
) {
  const pg = getSql();
  const content = encryptSecret(
    JSON.stringify({
      state,
      reason: redactLearning(reason),
      text: state === "approved" ? redactLearning(text) : "",
      actor,
      userId,
      at: new Date().toISOString(),
      revision,
    }),
  );
  const [row] =
    await pg`update agent_learning set state=${state},updated_at=now(),trail=trail||jsonb_build_array(${JSON.stringify({ content })}::text::jsonb)
 where organization_id=${org} and turn_id=${turn} and state=${state === "reverted" ? "approved" : "pending"}
 and ${revision}=(select max(revision) from agent_team_version where organization_id=${org})
 returning turn_id`;
  return !!row;
}
