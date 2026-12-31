import { setTimeout as delay } from "node:timers/promises";
import { sql as query } from "drizzle-orm";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { normalizeMeetingNotices } from "@/lib/meeting-notices";
import { isUazGroup } from "@/lib/uaz-account";
import { canReadBooking, canReadConversation, readCrmAccess } from "@/server/access/scope";
import { readContactProfile } from "@/server/contact-profile";
import { readMeetingAddress } from "./meeting-address";
import { publish } from "@/server/events/bus";
import { sendText, SendError } from "@/server/inbox/send";
import { moveLeadToStage } from "@/server/leads/stage-history";
import { smtpEnabled } from "@/server/mail/smtp";
import { notifyEvent } from "@/server/push/web";
import { attendanceUrl } from "./attendance";
import { MeetingEmailError, sendMeetingEmail, type MeetingEmail } from "./meeting-email";
import { maskedInviteAddress, meetingMessage } from "./meeting-message";
import { agendaEnabled } from "./flag";

type Job = {
  organization_id: string;
  booking_id: string;
  sequence: number;
  minutes: number;
  channel: "chat" | "email" | "team" | "pipeline";
  kind: MeetingEmail["kind"] | "invitation" | "attendance" | "attended";
};
type Outcome = {
  status: "skipped" | "sent" | "uncertain" | "failed";
  detail?: string;
  acceptedEmail?: string;
};
const skipped = (detail = "ineligible"): Outcome => ({ status: "skipped", detail });
const sent: Outcome = { status: "sent" };
const stale = new Error("meeting_changed");
const key = (j: Job) => getSql()`organization_id=${j.organization_id} and booking_id=${j.booking_id}
  and sequence=${j.sequence} and kind=${j.kind} and channel=${j.channel} and minutes=${j.minutes}`;

async function claim(j: Job) {
  const rows = await getSql()`update meeting_notice set status='sending',updated_at=now()
    where ${key(j)} and status='pending' returning 1`;
  return !!rows.length;
}

async function finish(j: Job, result: Outcome) {
  await getSql()`update meeting_notice set status=${result.status},detail=${result.detail ?? null},updated_at=now()
    where ${key(j)} and status='sending'`;
  publish(j.organization_id, { type: "booking.updated", data: { bookingId: j.booking_id } });
  return result;
}

function failure(error: unknown): Outcome {
  if (error === stale) return skipped("changed");
  if (error instanceof MeetingEmailError && error.code === "changed") return skipped("changed");
  if (error instanceof MeetingEmailError)
    return { status: error.code === "uncertain" ? "uncertain" : "failed", detail: error.code };
  if (error instanceof SendError && !error.deliveryUnconfirmed && error.code !== "meta_unavailable")
    return { status: "failed", detail: error.code };
  return { status: "uncertain" };
}

// Never take a destination, URL or identification from the queue payload or the AI.
async function active(j: Job) {
  if (!agendaEnabled()) return;
  const [b] = await getSql()`select b.*,p.name,p.wa_identity,v.assignee_id,
      extract(epoch from b.scheduled_at)*1000 start_ms,s.timezone,s.meeting_notices
    from booking b join contact p on p.id=b.contact_id and p.organization_id=b.organization_id
    left join conversation v on v.organization_id=b.organization_id and v.id=b.conversation_id
    left join calendar_settings s on s.organization_id=b.organization_id
    where b.organization_id=${j.organization_id} and b.id=${j.booking_id} and b.notice_sequence=${j.sequence}
      and b.kind='session' and not b.is_test and p.archived_at is null
      and (b.conversation_id is null or (v.contact_id=b.contact_id and not v.archived and not v.is_test))
      and (case when ${j.kind}='attended' then b.status='realizada' and b.scheduled_at<=now()
        when ${j.kind}='cancelled' then b.status='cancelada' and b.scheduled_at>now()
        else b.status='agendada' and b.scheduled_at>now() end)
      and (${j.kind}<>'attendance' or b.attendance='confirmed')
      and (${j.kind}<>'reminder' or (b.customer_reminders and ${j.minutes}=(
        select min(n) from unnest(s.reminder_minutes) n
        where b.scheduled_at-n*interval '1 minute' between coalesce(b.rescheduled_at,b.created_at) and now())))
    and exists(select 1 from meeting_notice n where ${key(j)} and n.scheduled_at=b.scheduled_at and n.status='sending'
      and (n.detail is distinct from 'recover' or (
        v.ai_enabled and v.handoff_at is null and not p.ai_paused
        and not crm_labels_human(v.organization_id,v.id)
        and exists(select 1 from agent_profile a where a.organization_id=b.organization_id and a.enabled)
        and not exists(select 1 from agent_incident i where i.organization_id=v.organization_id and i.conversation_id=v.id and i.paused and i.resolved_at is null)
        and not exists(select 1 from message m where m.organization_id=b.organization_id and m.conversation_id=v.id
          and m.created_at>=n.created_at and m.direction in ('out','in')))))`;
  if (!b || isUazGroup(b.wa_identity)) return;
  const prefs = normalizeMeetingNotices(b.meeting_notices);
  if (
    (j.channel === "email" || j.channel === "chat") &&
    ((!prefs.changes && (j.kind === "rescheduled" || j.kind === "cancelled")) ||
      !(j.kind === "reminder"
        ? j.channel === "chat"
          ? prefs.reminderChat
          : prefs.reminderEmail
        : prefs[j.channel]))
  )
    return;
  if (j.channel === "chat" && !b.conversation_id) return;
  if (b.creator_user_id && (j.channel === "chat" || j.channel === "email")) {
    const org = j.organization_id,
      userId = b.creator_user_id;
    const [member] =
      await getSql()`select role from member where organization_id=${org} and user_id=${userId} and not team_invitation_pending`;
    if (!member) return;
    const viewer = {
      organizationId: org,
      userId,
      role: member.role,
      access: await readCrmAccess(org, userId),
    };
    if (!canUseModule(viewer, "calendar", true) || !(await canReadBooking(viewer, b.id))) return;
    if (
      j.channel === "chat" &&
      (!canUseModule(viewer, "inbox", true) || !(await canReadConversation(viewer, b.conversation_id)))
    )
      return;
  }
  const start = new Date(Number(b.start_ms));
  const limits = b.notice_context?.limits;
  const cancelled = j.kind === "cancelled";
  const info: Omit<MeetingEmail, "to"> = {
    org: j.organization_id,
    bookingId: j.booking_id,
    name: b.name,
    title: b.title || "Reunião",
    host: b.host_name || "Equipe de atendimento",
    minutes: b.duration_minutes,
    start,
    timezone: b.timezone || "America/Sao_Paulo",
    sequence: j.sequence,
    includeIcs: prefs.ics,
    kind: j.kind === "reminder" || j.kind === "rescheduled" || j.kind === "cancelled" ? j.kind : "confirmed",
    meetingLink: cancelled ? null : b.meeting_link,
    description: cancelled ? undefined : prefs.message,
    confirmUrl:
      cancelled || b.attendance === "confirmed" ? undefined : attendanceUrl(b.id, start, "confirmar"),
    cancelUrl:
      cancelled || limits?.bookingCancel === false ? undefined : attendanceUrl(b.id, start, "cancelar"),
    rescheduleUrl:
      cancelled || limits?.bookingReschedule === false ? undefined : attendanceUrl(b.id, start, "reagendar"),
  };
  return { b, prefs, info };
}
type Active = NonNullable<Awaited<ReturnType<typeof active>>>;

async function email(j: Job, { b, info }: Active): Promise<Outcome> {
  if (b.link_pending && j.kind !== "cancelled") return skipped("link_pending");
  if (!(await smtpEnabled(j.organization_id))) return skipped("smtp_disabled");
  const address = await readMeetingAddress(j.organization_id, b.contact_id);
  if (!address) {
    const billing = (await readContactProfile(j.organization_id, b.contact_id))?.profile.email;
    return skipped(billing ? "billing_only" : "missing_email");
  }
  if (!z.email().max(254).safeParse(address).success) return skipped("invalid_email");
  await sendMeetingEmail({ ...info, to: address }, async () => {
    const latest = await active(j);
    return (
      latest?.b.contact_id === b.contact_id &&
      latest?.b.meeting_link === b.meeting_link &&
      (await smtpEnabled(j.organization_id)) &&
      (await readMeetingAddress(j.organization_id, b.contact_id)) === address
    );
  });
  return { ...sent, acceptedEmail: maskedInviteAddress(address) };
}

// The e-mail keeps running if the provider is slow. Its eventual result stays in
// the history. A chat response must never promise a delivery that didn't happen.
export async function inviteByEmail(
  org: string,
  id: string,
  sequence: number,
  kind: Job["kind"] = "invitation",
  minutes = 0,
) {
  const job: Job = { organization_id: org, booking_id: id, sequence, kind, channel: "email", minutes };
  return Promise.race([
    processJob(job).catch(() => skipped()),
    delay(2500, skipped("waiting"), { ref: false }),
  ]);
}

async function compose(j: Job, { b, info, prefs }: Active, ask = false) {
  const outcome = await inviteByEmail(j.organization_id, j.booking_id, j.sequence, j.kind, j.minutes);
  const askEmail = ask && j.kind === "confirmed" && prefs.askEmail && outcome.detail === "missing_email";
  return {
    ...meetingMessage(info, {
      buttons: prefs.buttons,
      reminderMinutes: j.minutes,
      acceptedEmail: outcome.acceptedEmail,
      askEmail,
      pending: b.link_pending,
    }),
    meetingEmailRequest: askEmail ? { id: j.booking_id, sequence: j.sequence } : undefined,
  };
}

async function notifyTeam(j: Job, { b, prefs }: Active): Promise<Outcome> {
  if (!prefs.notifyTeam) return skipped();
  const org = j.organization_id;
  const count = await notifyEvent(
    org,
    "calendar",
    [j.booking_id, j.kind, j.sequence].join(":"),
    async (viewer) => {
      const [member] =
        await getSql()`select 1 from member where organization_id=${org} and user_id=${viewer.userId}
      and not team_invitation_pending and (user_id=${b.creator_user_id} or id in (${b.assignee_id},${b.notice_context?.limits?.hostMemberId ?? null}))`;
      return !!member && canReadBooking(viewer, j.booking_id);
    },
  );
  return count ? sent : skipped("no_subscription");
}

async function advance(j: Job, { b, prefs }: Active): Promise<Outcome> {
  const org = j.organization_id,
    confirm = j.kind === "attendance";
  const target = confirm ? prefs.confirmedStage : prefs.attendedStage;
  if (!target || !b.lead_id) return skipped();
  const [deal] = await getSql()`select stage_id from lead where organization_id=${org} and id=${b.lead_id}
    and removed_from_funnel_at is null and contact_id=${b.contact_id}`;
  if (!deal) return skipped();
  const moved = await moveLeadToStage({
    organizationId: org,
    leadId: b.lead_id,
    toStageId: target,
    expectedStageId: deal.stage_id,
    source: "bot",
    extra: { lastActivityAt: new Date() },
    guard: async (tx) => {
      // Deterministic, explicitly configured calendar rule. No guessed card, cross-funnel jump or closing a sale.
      const [row] = await tx.execute(query`
        select 1 from booking b join lead l on l.organization_id=b.organization_id and l.id=b.lead_id and l.contact_id=b.contact_id
        join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
        join pipeline_stage t on t.organization_id=s.organization_id and t.funnel_id=s.funnel_id and t.id=${target}
        join calendar_settings cfg on cfg.organization_id=b.organization_id
        where b.id=${b.id} and b.organization_id=${org} and l.id=${b.lead_id} and b.notice_sequence=${j.sequence}
        and l.removed_from_funnel_at is null and s.kind='open' and t.kind='open' and t.position>s.position
        and cfg.meeting_notices->>${confirm ? "confirmedStage" : "attendedStage"}::text=t.id
        and (case when ${confirm} then b.attendance='confirmed' and b.status='agendada' else b.status='realizada' end)
        for share of b,s,t,cfg`);
      return !!row;
    },
  });
  return moved.ok && moved.changed ? sent : skipped("stage_unavailable");
}

async function processJob(j: Job): Promise<Outcome> {
  if (!(await claim(j))) return skipped();
  let result: Outcome;
  try {
    const row = await active(j);
    if (!row) result = skipped("changed");
    else if (j.channel === "team") result = await notifyTeam(j, row);
    else if (j.channel === "pipeline") result = await advance(j, row);
    else if (j.channel === "email") result = await email(j, row);
    else {
      const message = await compose(j, row);
      await sendText({
        organizationId: j.organization_id,
        conversationId: row.b.conversation_id,
        automated: true,
        text: message.text,
        meetingButtons: message.buttons,
        beforeSend: async () => {
          const current = await active(j);
          if (
            current?.b.conversation_id !== row.b.conversation_id ||
            current?.b.contact_id !== row.b.contact_id
          )
            throw stale;
        },
      });
      result = sent;
    }
  } catch (error) {
    result = failure(error);
  }
  return finish(j, result);
}

// Inline replies retain team-engine's locks, pause checks and per-turn audit.
// Only this turn can consume its reservation. The background worker can't race it.
export async function inlineConfirmation(
  org: string,
  thread: string,
  id: string,
  sequence: number | undefined,
  ask: boolean,
) {
  const [job] = await getSql()<Job[]>`update meeting_notice n set detail=null,updated_at=now()
    from booking b where b.id=n.booking_id and b.organization_id=n.organization_id and n.organization_id=${org}
      and b.id=${id} and b.conversation_id=${thread} and n.sequence=b.notice_sequence
      and n.sequence=coalesce(${sequence ?? null}::int,b.notice_sequence)
      and n.channel='chat' and n.status='sending' and n.detail='inline' returning n.*`;
  if (!job) return;
  try {
    const current = await active(job);
    if (!current) throw stale;
    const message = await compose(job, current, ask);
    return {
      message,
      async recheck() {
        const fresh = await active(job);
        if (fresh?.b.conversation_id !== thread || fresh?.b.contact_id !== current.b.contact_id) throw stale;
      },
      finish: (error?: unknown) => finish(job, error ? failure(error) : sent),
    };
  } catch (error) {
    await finish(job, failure(error));
    throw error;
  }
}

export async function dispatchMeetingNotices() {
  if (!agendaEnabled()) return;
  const pg = getSql();
  await pg`update meeting_notice n set status='skipped',detail='changed',updated_at=now()
    from booking b where n.organization_id=b.organization_id and n.booking_id=b.id
      and (n.status='pending' or (n.status='sending' and n.detail='inline'))
      and (n.sequence<>b.notice_sequence or n.scheduled_at<>b.scheduled_at)`;
  // A turn that crashed *before* taking the inline claim made no provider call.
  // Once claimed we cannot safely repeat it, even after a restart.
  await pg`update meeting_notice set status='pending',detail='recover',updated_at=now()
    where status='sending' and detail='inline' and updated_at<now()-interval '2 minutes'`;
  await pg`update meeting_notice set status='uncertain',detail='interrupted',updated_at=now()
    where status='sending' and updated_at<now()-interval '15 minutes'`;
  const jobs = await pg<Job[]>`select * from meeting_notice n where status='pending' and due<=now()
    and (channel<>'email' or not exists (
      select 1 from meeting_notice c where c.organization_id=n.organization_id and c.booking_id=n.booking_id
      and c.sequence=n.sequence and c.kind=n.kind and c.minutes=n.minutes and c.channel='chat'
      and c.status='pending'))
    order by due,booking_id,channel limit 30`;
  for (let i = 0; i < jobs.length; i += 5) await Promise.all(jobs.slice(i, i + 5).map((j) => processJob(j)));
}
