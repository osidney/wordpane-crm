import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { addDaysISO, dayIsoInTz } from "@/lib/time/slots";
import { barberMonthlyCommissions, barberProfile, barberReturns, createBarberFollowup, saveBarberCommission, saveBarberProfile } from "@/server/barber/service";
import { bookSchedule, createProfessional, createScheduleService, scheduleCatalog, updateScheduleAppointment } from "@/server/vertical-scheduling/service";

async function run() {
  assert.ok(["127.0.0.1", "localhost"].includes(new URL(process.env.DATABASE_URL ?? "").hostname), "Use um banco isolado local.");
  const db = getSql();
  const key = randomUUID();
  const org = "barber-qa-" + key;
  const other = org + "-other";
  const contact = key + "-contact";
  const userId = key + "-user";
  const timezone = "America/Sao_Paulo";
  try {
    await db`insert into organization (id,name) values (${org},'Barbearia de teste'),(${other},'Outra empresa')`;
    await db`insert into contact (id,organization_id,wa_identity,name) values (${contact},${org},${contact},'Patrícia')`;
    await db`insert into "user" (id,name,email) values (${userId},'Equipe de teste',${userId+"@fixture.example"})`;
    await db`insert into member (id,organization_id,user_id,role) values (${key},${org},${userId},'owner')`;
    await db`insert into settings_module (organization_id,module) values (${org},'tasks')`;
    await createProfessional(org, "barber", { name: "Barbeira", specialization: "Cortes", location: "Centro", opens: "09:00", closes: "18:00", weekdays: [1, 2, 3, 4, 5, 6, 7] });
    await createScheduleService(org, "barber", { name: "Corte", duration: 30, price: 50 });
    const catalog = await scheduleCatalog(org, "barber");
    const professional = catalog.professionals[0]!.id;
    const service = catalog.services[0]!.id;

    await saveBarberProfile(org, { contact, preferred: professional, preferences: "Corte curto", cadence: 14 });
    assert.deepEqual(await barberProfile(org, contact), { contact, preferred: professional, preferences: "Corte curto", cadence: 14 });
    assert.equal((await barberProfile(other, contact)).preferences, "");
    await assert.rejects(saveBarberProfile(other, { contact, preferred: professional, preferences: "Outro", cadence: 14 }), /indisponível/);

    await saveBarberCommission(org, { professional, percent: "40" });
    const today = dayIsoInTz(new Date(), timezone);
    const appointment = await bookSchedule(org, "barber", { contact, professional, service, day: addDaysISO(today, 1), time: "10:00", packageId: "" });
    const completed = new Date(Date.now() - 60 * 60_000);
    const completedDay = dayIsoInTz(completed, timezone);
    await db`update vertical_appointment set starts_at=${completed.toISOString()}::timestamptz,ends_at=now()-interval '30 minutes'
      where organization_id=${org} and id=${appointment}`;
    await updateScheduleAppointment(org, "barber", appointment, "done");
    await saveBarberCommission(org, { professional, percent: 60 });
    const [commission] = await barberMonthlyCommissions(org, completedDay.slice(0, 7), timezone);
    assert.equal(commission?.basis, 6000);
    assert.equal(commission?.completed, 1);
    assert.equal(commission?.revenue, 5000);
    assert.equal(commission?.commission, 2000);
    assert.equal((await barberMonthlyCommissions(other, completedDay.slice(0, 7), timezone)).length, 0);

    const [pending] = await barberReturns(org, timezone);
    assert.equal(pending?.due, addDaysISO(completedDay, 14));
    assert.equal(pending?.task, null);
    const actor = { organizationId: org, userId, role: "owner" };
    const tasks = await Promise.all([createBarberFollowup(actor, contact), createBarberFollowup(actor, contact)]);
    assert.equal(tasks[0].id, tasks[1].id);
    assert.equal(tasks.filter(item => !item.already).length, 1);
    const [task] = await db`select assignee_id, links from crm_task where id=${tasks[0].id}`;
    assert.equal(task?.assignee_id, key);
    assert.deepEqual(task?.links, [{ kind: "contact", id: contact }]);
    assert.equal((await barberReturns(org, timezone, "", contact, userId))[0]?.task, tasks[0].id);
    const [hiddenTask] = await barberReturns(org, timezone, "", contact, key + "-other-user");
    assert.equal(hiddenTask?.hasTask, true);
    assert.equal(hiddenTask?.task, null);
    console.log("Barbearias: preferências, isolamento por empresa, comissão histórica e tarefa de retorno sem duplicidade validados.");
  } finally {
    await db`delete from organization where id in (${org},${other})`;
    await db`delete from "user" where id=${userId}`;
    await db.end();
  }
}
void run();
