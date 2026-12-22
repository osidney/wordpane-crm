import { getSql } from "@/lib/db";
import { humanIntent } from "@/lib/agent-handoff";
import {
  instagramKeyword,
  matchesInstagramKeyword,
  type InstagramButtons,
  type InstagramRuleSettings,
} from "@/lib/instagram-automations";
import type { InstagramRule } from "./automation-store";

export type Activation = InstagramRule & {
  comment_id: string;
  flow_cursor: number;
  flow_busy: boolean;
  person_full_name: string | null;
  person_username: string | null;
  within_window: boolean;
  sent_buttons: boolean;
};
type Steps = NonNullable<InstagramRuleSettings["steps"]>;
export async function tracked(
  org: string,
  automationId: string,
  eventId: string,
  buttons?: InstagramButtons,
) {
  if (buttons?.[0]?.type !== "url") return buttons;
  const { trackInstagramButtons } = await import("./automation-files");
  return trackInstagramButtons({
    organizationId: org,
    automationId,
    eventId,
    buttons,
  });
}

export function plan(
  steps: Steps,
  cursor: number,
  text: string,
  mode: InstagramRuleSettings["match"],
) {
  const prev = steps[cursor - 1];
  const explicit =
    prev?.type === "message" &&
    prev.buttons?.some(
      (b) =>
        b.type === "human" &&
        instagramKeyword(b.label) === instagramKeyword(text),
    );
  if (humanIntent(text) === "request" || explicit) return "human";
  if (cursor >= steps.length) return null;
  if (
    /^(nao|pare|parar|sair|cancelar|stop|remover|descadastrar)($| )/.test(
      instagramKeyword(text),
    )
  )
    return "stop";
  const wait = steps[cursor];
  if (
    wait?.type === "wait" &&
    wait.keywords.length &&
    !matchesInstagramKeyword(text, wait.keywords, mode)
  )
    return "waiting";
  const begin = wait?.type === "wait" ? cursor + 1 : cursor;
  let end = begin;
  while (end < steps.length && steps[end]?.type !== "wait") end++;
  return { actions: steps.slice(begin, end), end };
}

export async function runSequence(
  org: string,
  rule: Activation,
  input: {
    id: string;
    at: Date;
    personId: string;
    name: string | null;
    text: string;
  },
  hooks: {
    send: (text: string, buttons?: InstagramButtons) => Promise<unknown>;
    handoff?: () => Promise<void>;
    conversationId?: string;
    personalize: (text: string) => string;
    move: (from: string, to: string, eventId: string) => Promise<boolean>;
  },
) {
  const steps = rule.settings.steps!;
  if (!rule.within_window) return false;
  const decision = plan(
    steps,
    rule.flow_cursor,
    input.text,
    rule.settings.match,
  );
  if (!decision) return rule.flow_busy;
  // A pending keyword consumes the turn without advancing the cursor or
  // dispatching an unrelated AI response.
  if (decision === "waiting") return true;
  const sql = getSql();
  // Reserve both the incoming delivery and its range of actions before I/O.
  // An ambiguous send must never be retried by a duplicate webhook.
  const eventId = await sql.begin(async (tx) => {
    const [row] =
      await tx`select c.flow_cursor,c.flow_busy from instagram_automation_event c
 join instagram_automation r on r.organization_id=c.organization_id and r.id=c.automation_id
 join settings_module m on m.organization_id=c.organization_id and m.module='instagram_automations'
 where c.organization_id=${org} and c.id=${rule.comment_id}::uuid and c.connection_key=${rule.connection_key}
 and r.id=${rule.id}::uuid and r.settings=${JSON.stringify(rule.settings)}::text::jsonb
 and r.active_since<=c.received_at and c.comment_deleted_at is null and c.repeat_reset_at is null
 and (c.flow_updated_at is null or c.flow_updated_at<=${input.at.toISOString()}::timestamptz)
 for update of c`;
    if (!row) return null;
    if (
      decision !== "human" &&
      (row.flow_cursor !== rule.flow_cursor || row.flow_busy)
    )
      return null;
    const [event] =
      await tx`insert into instagram_automation_event(organization_id,connection_key,automation_id,kind,external_id,post_id,person_id,person_name,text,received_at,state,started_at,funnel_result)
 values(${org},${rule.connection_key},${rule.id}::uuid,'direct',${input.id},${rule.post_id},${input.personId},${input.name},${input.text},${input.at.toISOString()}::timestamptz,'processing',now(),${decision === "human" ? "human" : "sequence"})
 on conflict (organization_id,connection_key,kind,external_id) do nothing returning id`;
    if (!event) return null;
    await tx`update instagram_automation_event set flow_busy=true,flow_cursor=${typeof decision === "string" ? steps.length : decision.end},flow_updated_at=${input.at.toISOString()}::timestamptz where organization_id=${org} and id=${rule.comment_id}::uuid`;
    return String(event.id);
  });
  if (!eventId) return true;
  let dispatch = false;
  let failed = false;
  try {
    let from = rule.settings.entryStageId;
    for (const prev of steps.slice(0, rule.flow_cursor))
      if (prev.type === "move") from = prev.toStageId;
    const actions =
      decision === "human"
        ? [{ type: "human" } as const]
        : decision === "stop"
          ? []
          : decision.actions;
    for (const step of actions) {
      if (step.type === "human") {
        if (!hooks.handoff) throw Error();
        await hooks.handoff();
        break;
      }
      if (hooks.conversationId) {
        const [active] =
          await sql`select 1 from conversation v join instagram_automation r on r.organization_id=v.organization_id join settings_module m on m.organization_id=v.organization_id and m.module='instagram_automations'
 join instagram_automation_event c on c.organization_id=r.organization_id and c.automation_id=r.id and c.id=${rule.comment_id}::uuid
 where v.organization_id=${org} and v.id=${hooks.conversationId} and v.channel='instagram' and v.handoff_at is null and v.ai_enabled
 and c.flow_busy and c.comment_deleted_at is null and c.repeat_reset_at is null
 and not exists(select 1 from instagram_automation_event d where d.organization_id=c.organization_id
   and d.connection_key=c.connection_key and d.kind='direct' and d.person_id=c.direct_recipient_id
   and d.received_at>=c.direct_sent_at and d.funnel_result='human')
 and r.id=${rule.id}::uuid and r.active_since is not null and r.settings=${JSON.stringify(rule.settings)}::text::jsonb`;
        if (!active) {
          // A person took over, the automation was paused, or the comment
          // ceased to be eligible. Never resume at a later action.
          await sql`update instagram_automation_event set flow_cursor=${steps.length} where organization_id=${org} and id=${rule.comment_id}::uuid`;
          break;
        }
      }
      if (step.type === "agent") {
        dispatch = true;
        break;
      }
      if (step.type === "move") {
        if (!(await hooks.move(from, step.toStageId, eventId))) throw Error();
        from = step.toStageId;
      } else if (step.type === "message") {
        const body = hooks.personalize(step.text);
        const buttons = await tracked(org, rule.id, eventId, step.buttons);
        if (buttons?.length) await hooks.send(body, buttons);
        else await hooks.send(body);
        await sql`update instagram_automation_event set direct_sent_at=now(),private_reply_text=${body} where organization_id=${org} and id=${eventId}::uuid`;
      } else if (step.type === "file") {
        if (!hooks.conversationId) throw Error();
        const { sendInstagramFile } = await import("./automation-files");
        await sendInstagramFile({
          organizationId: org,
          conversationId: hooks.conversationId,
          fileId: step.fileId,
          asLink: step.asLink,
          automationId: rule.id,
          eventId,
        });
        await sql`update instagram_automation_event set direct_sent_at=now() where organization_id=${org} and id=${eventId}::uuid`;
      }
    }
  } catch {
    failed = true;
  }
  await sql.begin(async (tx) => {
    await tx`update instagram_automation_event set state=${failed ? "failed" : "completed"},detail=${failed ? "Sequência interrompida. Verifique a conversa, a mídia e o funil antes de prosseguir." : null} where organization_id=${org} and id=${eventId}::uuid`;
    await tx`update instagram_automation_event set flow_busy=false,flow_cursor=case when ${failed} then ${steps.length} else flow_cursor end where organization_id=${org} and id=${rule.comment_id}::uuid`;
  });
  return !dispatch;
}
