import { expect, it, vi } from "vitest";
import postgres from "postgres";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import { dispatchMeetingNotices, inlineConfirmation } from "@/server/agenda/meeting-dispatch";
import { dispatchMeetingReminders } from "@/server/agenda/meeting-reminders";
import { MeetingEmailError } from "@/server/agenda/meeting-email";
import { recordAttendance } from "@/server/agenda/attendance";

const stubs = vi.hoisted(() => ({
  chat: vi.fn(
    async (input: {
      beforeSend: () => Promise<void>;
      text: string;
      meetingButtons?: { text: string; buttons: { text: string }[] };
    }) => {
      await input.beforeSend();
    },
  ),
  mail: vi.fn(async (_args: unknown) => {}),
  push: vi.fn(async () => 1),
}));
vi.mock("@/server/inbox/send", () => ({ sendText: stubs.chat, SendError: class extends Error {} }));
vi.mock("@/server/agenda/meeting-email", async (original) => ({
  ...(await original<typeof import("@/server/agenda/meeting-email")>()),
  sendMeetingEmail: stubs.mail,
}));
vi.mock("@/server/push/web", () => ({ notifyEvent: stubs.push }));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    APP_BASE_URL: "https://example.invalid",
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
  }),
}));
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "confirma, lembra e atualiza a reserva uma vez por canal e por horário, sem vazar dados",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1") throw Error("Somente banco local");
    const pg = postgres(url, { max: 5, ...PG_CONNECTION_OPTIONS });
    const globals = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    globals.__wordpanecrmSql = pg;
    const org = crypto.randomUUID(),
      id = crypto.randomUUID(),
      stage = crypto.randomUUID(),
      next = crypto.randomUUID(),
      last = crypto.randomUUID();
    const start = new Date(Date.now() + 50 * 60000).toISOString();
    const now = new Date().toISOString();
    const meet = "https://meet.example.invalid/123";
    const memberEmail = "cliente@example.com";
    const receipts = () =>
      pg`select kind,channel,status,detail,minutes from meeting_notice where organization_id=${org} order by sequence,kind,channel`;
    const concurrent = async () => Promise.all([dispatchMeetingNotices(), dispatchMeetingNotices()]);
    try {
      vi.stubEnv("AGENDA", "on");
      await pg`insert into organization(id,name) values(${org},'Teste')`;
      await pg`insert into contact(wa_identity,id,organization_id,name,ficha) values('551199991000',${id},${org},'Cliente',${pg.json({ email: memberEmail })})`;
      await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
      await pg`insert into pipeline_stage(id,organization_id,name,position) values(${stage},${org},'Entrada',1),(${next},${org},'Confirmada',2),(${last},${org},'Realizada',3)`;
      await pg`insert into lead(id,organization_id,contact_id,stage_id) values(${id},${org},${id},${stage})`;
      await pg`insert into calendar_settings(id,organization_id,weekly_hours,meeting_notices,reminder_minutes) values
      (${id},${org},'{}',${pg.json({ reminderEmail: true, askEmail: true, confirmedStage: next, attendedStage: last })},array[1440,60,15])`;
      await pg`insert into smtp_settings(organization_id,enabled,host,port,security,username,from_email)
      values(${org},true,'smtp.example.invalid',587,'starttls','','empresa@example.com')`;
      await pg`insert into booking(id,organization_id,contact_id,lead_id,conversation_id,source,scheduled_at,duration_minutes,notice_context,created_at,notes)
      values(${id},${org},${id},${id},${id},'ai',${start},30,'{"origin":"shared"}',now()-interval '2 days','anotação interna')`;
      await pg`update booking set notice_ready=true,meeting_link=${meet} where id=${id}`;
      expect(await receipts()).toHaveLength(3);
      await concurrent();
      expect(await receipts()).toMatchObject([
        { channel: "chat", status: "sent" },
        { channel: "email", status: "sent" },
        { channel: "team", status: "sent" },
      ]);
      expect(stubs.chat).toHaveBeenCalledOnce();
      expect(stubs.mail).toHaveBeenCalledOnce();
      expect(stubs.mail).toHaveBeenCalledWith(
        expect.objectContaining({
          org,
          to: memberEmail,
          includeIcs: true,
          kind: "confirmed",
          meetingLink: meet,
        }),
        expect.any(Function),
      );
      const initial = stubs.chat.mock.calls[0]![0];
      expect(initial.meetingButtons?.text).toContain("c***@example.com");
      expect(initial.meetingButtons?.text).not.toContain("http");
      expect(initial.meetingButtons?.buttons.map((b) => b.text)).toEqual([
        "Entrar na reunião",
        "Reagendar",
        "Cancelar reunião",
      ]);
      expect(initial.text).toContain(meet);
      expect(JSON.stringify([stubs.chat.mock.calls, await receipts()])).not.toMatch(
        /cliente@example|anotação interna/,
      );
      expect(JSON.stringify(stubs.mail.mock.calls)).not.toContain("anotação interna");
      stubs.mail.mockRejectedValueOnce(new MeetingEmailError("rejected"));
      await Promise.all([dispatchMeetingReminders(), dispatchMeetingReminders()]);
      expect(stubs.chat).toHaveBeenCalledTimes(2);
      expect(stubs.mail).toHaveBeenCalledTimes(2);
      expect(stubs.chat.mock.calls[1]![0].text).not.toContain("Também enviamos");
      expect((await receipts()).filter((n) => n.kind === "reminder")).toMatchObject([
        { channel: "chat", minutes: 60, status: "sent" },
        { channel: "email", minutes: 60, status: "failed", detail: "rejected" },
      ]);
      expect(await recordAttendance(org, { id, time: start, action: "confirmar" })).toBe(true);
      await concurrent();
      expect((await pg`select stage_id from lead where id=${id}`)[0]?.stage_id).toBe(next);
      // A reminder that would have been due before the reschedule must not fire.
      const moved = new Date(Date.now() + 30 * 60000).toISOString();
      await pg`update booking set scheduled_at=${moved},attendance=null where id=${id}`;
      stubs.chat.mockRejectedValueOnce(new Error("timeout"));
      await dispatchMeetingReminders();
      await concurrent();
      expect((await receipts()).filter(r=>r.kind==="reminder")).toHaveLength(2);
      expect(stubs.mail).toHaveBeenLastCalledWith(
        expect.objectContaining({ sequence: 1, kind: "rescheduled", start: new Date(moved) }),
        expect.any(Function),
      );
      expect(
        (await receipts()).filter((n) => n.kind === "rescheduled" && n.channel === "chat")[0]?.status,
      ).toBe("uncertain");
      await concurrent();
      expect(stubs.chat).toHaveBeenCalledTimes(3);
      await pg`update booking set scheduled_at=now()+interval '5 days' where id=${id}`;
      await pg`update booking set status='cancelada' where id=${id}`;
      await concurrent();
      expect(stubs.mail).toHaveBeenCalledTimes(4);
      expect(stubs.mail).toHaveBeenLastCalledWith(
        expect.objectContaining({ sequence: 3, kind: "cancelled", meetingLink: null }),
        expect.any(Function),
      );
      expect(stubs.chat.mock.calls[3]![0].text).not.toContain("https://");
      expect(
        (
          await pg`select count(*) n from meeting_notice where booking_id=${id} and sequence=2 and status='skipped'`
        )[0]?.n,
      ).toBe("3");

      const second = crypto.randomUUID();
      await pg`update contact set ficha='{}' where id=${id}`;
      await pg`insert into booking(id,organization_id,contact_id,lead_id,conversation_id,source,scheduled_at,duration_minutes,notice_context)
      values(${second},${org},${id},${id},${id},'ai',${start},30,'{"origin":"agent"}')`;
      await pg`update booking set notice_ready=true,notice_inline=true,meeting_link=${meet} where id=${second}`;
      expect(await inlineConfirmation(org, "wrong", second, 0, true)).toBeUndefined();
      const reply = await inlineConfirmation(org, id, second, 0, true);
      expect(reply?.message.meetingEmailRequest).toEqual({ id: second, sequence: 0 });
      expect(reply?.message.text).toContain("responda apenas com seu e-mail");
      await reply?.recheck();
      await reply?.finish();
      expect(await inlineConfirmation(org, id, second, 0, true)).toBeUndefined();
      await concurrent();
      expect(stubs.chat).toHaveBeenCalledTimes(4);
      await pg`update booking set scheduled_at=${now} where id=${second}`;
      await pg`update booking set status='realizada' where id=${second}`;
      await concurrent();
      expect((await pg`select stage_id from lead where id=${id}`)[0]?.stage_id).toBe(last);
      await pg`update calendar_settings set meeting_notices='{"chat":false,"email":false,"notifyTeam":false}' where organization_id=${org}`;
      await pg`insert into booking(id,organization_id,contact_id,conversation_id,source,scheduled_at,duration_minutes,notice_context)
      values(${id + "off"},${org},${id},${id},'manual',${start},30,'{"origin":"agenda"}')`;
      await pg`update booking set notice_ready=true where id=${id + "off"}`;
      expect(await pg`select 1 from meeting_notice where booking_id=${id + "off"}`).toHaveLength(0);
    } finally {
      await pg`delete from organization where id=${org}`;
      delete globals.__wordpanecrmSql;
      await pg.end();
      vi.unstubAllEnvs();
    }
  },
  20000,
);
