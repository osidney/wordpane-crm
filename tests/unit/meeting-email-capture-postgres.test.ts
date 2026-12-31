import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import { emptyContactProfile } from "@/lib/contact-profile";
import { captureMeetingEmail } from "@/server/agenda/meeting-email-capture";
import { attendanceBooking, recordAttendance } from "@/server/agenda/attendance";

vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 8).toString("base64") }) }));
const url = process.env.AGENT_TEST_DB;

it.skipIf(!url)("captura somente a próxima resposta autorizada e cria um único convite, preservando os outros dados", async () => {
  if (!url || new URL(url).hostname !== "127.0.0.1") throw Error("Somente banco local");
  const pg = postgres(url, { max: 3, ...PG_CONNECTION_OPTIONS });
  const globals = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
  globals.__wordpanecrmSql = pg;
  const org = crypto.randomUUID(), thread = crypto.randomUUID(), contact = crypto.randomUUID();
  const booking = crypto.randomUUID(), previous = crypto.randomUUID(), seed = crypto.randomUUID(), inbound = crypto.randomUUID();
  const email = "cliente@example.com";
  const input = { org, thread, contact, previous, inbound, email, booking, sequence: 0 };
  const profile = { ...emptyContactProfile(), city: "Recife" };
  const capture = () => captureMeetingEmail(input);
  const start = new Date(Date.now() + 3 * 86400000).toISOString();
  const query = { id: booking, time: start, action: "reagendar" as const };
  try {
    vi.stubEnv("AGENDA", "on");
    await pg`insert into organization(id,name) values(${org},'Teste')`;
    await pg`insert into contact(id,organization_id,name,wa_identity,phone,directory_profile)
      values(${contact},${org},'Ana','5511999999999','5511999999999',${pg.json(encryptSecret(JSON.stringify(profile)))})`;
    await pg`insert into conversation(id,organization_id,contact_id) values(${thread},${org},${contact})`;
    await pg`insert into calendar_settings(id,organization_id,weekly_hours,meeting_notices)
      values(${org},${org},'{}','{"askEmail":true}')`;
    await pg`insert into smtp_settings(organization_id,enabled,host,port,security,username,from_email)
      values(${org},true,'smtp.example.com',587,'starttls','','empresa@example.com')`;
    await pg`insert into booking(id,organization_id,contact_id,conversation_id,source,scheduled_at,duration_minutes,notice_context)
      values(${booking},${org},${contact},${thread},'ai',${start},30,'{"origin":"agent"}')`;
    await pg`update booking set notice_ready=true where id=${booking}`;
    await pg`insert into message(id,organization_id,conversation_id,direction,text,created_at)
      values(${seed},${org},${thread},'in','Opção 1',now()-interval '3 minutes')`;
    await pg`insert into agent_turn(id,organization_id,conversation_id,message_id,revision,mode,stage,channel,reason,state,result,sent_at)
      values(${previous},${org},${thread},${seed},1,'auto','','whatsapp','','sent',
      ${pg.json({ reply: "Qual é seu e-mail?", meetingEmailRequest: { id: booking, sequence: 0 } })},now()-interval '2 minutes')`;
    await pg`insert into message(id,organization_id,conversation_id,direction,text)
      values(${inbound},${org},${thread},'in',${email})`;
    expect(await capture()).toBe(false);
    await pg`update meeting_notice set status='skipped',detail='missing_email'
      where organization_id=${org} and booking_id=${booking} and channel='email' and kind='confirmed'`;
    vi.stubEnv("AGENDA", "off");
    expect(await capture()).toBe(false);
    vi.stubEnv("AGENDA", "on");
    for (const change of [{ org: crypto.randomUUID() }, { email: "outra@example.com" }, { email: "inválido" },
      { contact: crypto.randomUUID() }, { thread: crypto.randomUUID() }, { sequence: 1 }, { previous: inbound }]) {
      expect(await captureMeetingEmail({ ...input, ...change })).toBe(false);
    }
    await pg`update agent_turn set sent_at=now()-interval '16 minutes' where id=${previous}`;
    expect(await capture()).toBe(false);
    await pg`update agent_turn set sent_at=now()-interval '2 minutes' where id=${previous}`;
    await pg`update smtp_settings set enabled=false where organization_id=${org}`;
    expect(await capture()).toBe(false);
    await pg`update smtp_settings set enabled=true where organization_id=${org}`;
    for (const prefs of [{ email: false, askEmail: true }, { askEmail: false }]) {
      await pg`update calendar_settings set meeting_notices=${pg.json(prefs)} where organization_id=${org}`;
      expect(await capture()).toBe(false);
    }
    await pg`update calendar_settings set meeting_notices='{"askEmail":true}' where organization_id=${org}`;
    await pg`update booking set is_test=true where id=${booking}`;
    expect(await capture()).toBe(false);
    expect(await attendanceBooking(query)).toBeNull();
    await pg`update booking set is_test=false,link_pending=true where id=${booking}`;
    expect(await capture()).toBe(false);
    await pg`update booking set link_pending=false where id=${booking}`;
    const extra = crypto.randomUUID();
    await pg`insert into message(id,organization_id,conversation_id,direction,text)
      values(${extra},${org},${thread},'out','Outro atendimento')`;
    expect(await capture()).toBe(false);
    await pg`delete from message where id=${extra}`;
    const payer = { name: "Ana", phone: "5511999999999", email: "cadastro@example.com", cpfCnpj: "12345678901",
      city: "Recife", state: "PE", postalCode: "50000000", address: "Rua A", addressNumber: "123", province: "Centro", complement: "" };
    await pg`insert into billing_profile(organization_id,contact_id,details)
      values(${org},${contact},${pg.json(encryptSecret(JSON.stringify(payer)))})`;
    expect(await capture()).toBe(false);
    await pg`delete from billing_profile where contact_id=${contact}`;
    await pg`insert into meeting_notice(organization_id,booking_id,sequence,scheduled_at,kind,channel,status)
      values(${org},${booking},0,${start},'invitation','email','sent')`;
    expect(await capture()).toBe(false);
    await pg`delete from meeting_notice where booking_id=${booking} and kind='invitation'`;
    const responses = await Promise.all([capture(), capture()]);
    expect(responses.sort()).toEqual([false, true]);
    expect(await capture()).toBe(false);
    const [person] = await pg`select directory_profile,ficha from contact where id=${contact}`;
    expect(person!.ficha).toBeNull();
    expect(JSON.stringify(person)).not.toContain(email);
    expect(JSON.parse(decryptSecret(person!.directory_profile))).toEqual({ ...profile, email });
    const [turn] = await pg`select result from agent_turn where id=${previous}`;
    expect(turn!.result).toEqual({ reply: "Qual é seu e-mail?" });
    expect(await pg`select status from meeting_notice where organization_id=${org} and booking_id=${booking} and sequence=0
      and scheduled_at=${start} and channel='email' and kind='invitation' and due-created_at=interval '8 seconds'`)
      .toEqual([{ status: "pending" }]);

    expect(await attendanceBooking(query)).toMatchObject({ organization_id: org, conversation_id: thread });
    expect(await recordAttendance(org, query)).toBe(false);
    const cancellation = { ...query, action: "cancelar" as const };
    expect(await recordAttendance(crypto.randomUUID(), cancellation)).toBe(false);
    await pg`update booking set notice_context='{"origin":"agent","limits":{"bookingCancel":false}}' where id=${booking}`;
    expect(await recordAttendance(org, cancellation)).toBe(false);
    await pg`update booking set notice_context='{"origin":"agent"}' where id=${booking}`;
    expect(await recordAttendance(org, cancellation)).toBe(true);
    expect(await attendanceBooking(query)).toBeNull();
    expect(await pg`select status from meeting_notice where organization_id=${org} and booking_id=${booking}
      and kind='cancelled' and channel='email' and sequence=1`).toEqual([{ status: "pending" }]);
  } finally {
    vi.unstubAllEnvs();
    await pg`delete from organization where id=${org}`;
    await pg.end();
    delete globals.__wordpanecrmSql;
  }
});
