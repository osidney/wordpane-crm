import postgres from "postgres";
import { expect, it } from "vitest";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import { DEFAULT_MEETING_NOTICES } from "@/lib/meeting-notices";
import { CalendarSettingsError, getSettings, listNoticeStages, upsertSettings } from "@/server/agenda/settings";

const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)("salva confirmações parciais no Postgres e limita as etapas à empresa da agenda", async () => {
  if (!url || new URL(url).hostname !== "127.0.0.1") throw Error("Somente banco local");
  const pg = postgres(url, { max: 3, ...PG_CONNECTION_OPTIONS });
  const globals = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
  globals.__wordpanecrmSql = pg;
  const org = crypto.randomUUID(), other = crypto.randomUUID();
  const first = crypto.randomUUID(), second = crypto.randomUUID();
  const closed = crypto.randomUUID(), foreign = crypto.randomUUID();
  try {
    await pg`insert into organization(id,name) values(${org},'A'),(${other},'B')`;
    await pg`insert into pipeline_stage(id,organization_id,name,position,kind) values
      (${first},${org},'Pré-venda',1,'open'),(${second},${org},'Retorno',2,'open'),
      (${closed},${org},'Ganho',3,'won'),(${foreign},${other},'Outro',3,'open')`;
    expect((await listNoticeStages(org)).map(s => s.id)).toEqual([first, second]);
    expect((await getSettings(org)).meetingNotices).toEqual(DEFAULT_MEETING_NOTICES);
    await upsertSettings(org, { reminderMinutes: [15], meetingNotices: { email: false, confirmedStage: first } });
    await upsertSettings(org, { meetingNotices: { attendedStage: second, message: " Até a reunião! " } });
    await Promise.all([
      upsertSettings(org, { meetingNotices: { chat: false } }),
      upsertSettings(org, { meetingNotices: { buttons: false } }),
    ]);
    await upsertSettings(org, { slotMinutes: 45 });
    for (const id of [foreign, closed, first]) {
      await expect(upsertSettings(org, { meetingNotices: { attendedStage: id } })).rejects.toBeInstanceOf(CalendarSettingsError);
    }
    const saved = await getSettings(org);
    expect(saved.meetingNotices).toEqual({
      ...DEFAULT_MEETING_NOTICES, chat: false, email: false, buttons: false, message: "Até a reunião!",
      confirmedStage: first, attendedStage: second,
    });
    expect(saved.reminderMinutes).toEqual([15]);
    expect(saved.slotMinutes).toBe(45);
    expect((await getSettings(other)).meetingNotices).toEqual(DEFAULT_MEETING_NOTICES);
  } finally {
    await pg`delete from organization where id in (${org},${other})`;
    await pg.end();
    delete globals.__wordpanecrmSql;
  }
});
