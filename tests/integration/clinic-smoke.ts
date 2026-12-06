import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { addDaysISO, dayIsoInTz } from "@/lib/time/slots";
import {
  addClinicWaitlist, clinicIndicators, clinicPatients, clinicWaitlist, placeClinicWaitlist, saveClinicPatient,
} from "@/server/clinic/service";
import {
  bookSchedule, createProfessional, createScheduleService, scheduleCatalog,
} from "@/server/vertical-scheduling/service";

async function run() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname === "/wordpane_clinic_qa", "Use o banco local exclusivo da clínica.");
  const db = getSql();
  const id = randomUUID();
  const org = "clinic-qa-" + id;
  const other = org + "-other";
  const patient = id + "-patient";
  const guardian = id + "-guardian";
  const stranger = id + "-stranger";
  const zone = "America/Sao_Paulo";
  const today = dayIsoInTz(new Date(), zone);
  const day = addDaysISO(today, 1);
  try {
    await db`insert into organization(id,name) values(${org},'Clínica local'),(${other},'Outra empresa')`;
    await db`insert into contact(id,organization_id,wa_identity,name) values
      (${patient},${org},${patient},'Joana de teste'),
      (${guardian},${org},${guardian},'Ana de teste'),
      (${stranger},${other},${stranger},'Roberto de teste')`;
    const profile = { contact: patient, guardian, payment: "insurance" as const, unit: "Centro", returnOn: day };
    await assert.rejects(saveClinicPatient(org, { ...profile, guardian: stranger }), /empresa/);
    await saveClinicPatient(org, profile);
    assert.equal((await clinicPatients(org, "", patient))[0]?.guardian, guardian);
    assert.equal((await clinicPatients(other, "", patient)).length, 0);
    await createProfessional(org,"clinic",{name:"Profissional",specialization:"Consulta",location:"Centro",opens:"09:00",closes:"18:00",weekdays:[1,2,3,4,5,6,7]});
    await createScheduleService(org,"clinic",{name:"Primeira consulta",duration:30,price:10000});
    const { professionals, services } = await scheduleCatalog(org, "clinic");
    const professional = professionals[0]!.id;
    const service = services[0]!.id;
    const request = { contact: patient, service, professional, fromOn: day, throughOn: day };
    await addClinicWaitlist(org, request);
    await assert.rejects(addClinicWaitlist(org, request), /já estar na fila/);
    const [entry] = await clinicWaitlist(org, zone);
    assert.ok(entry);
    assert.equal(entry.matches.length, 0);
    assert.equal((await clinicWaitlist(other, zone)).length, 0);
    const appointment = await bookSchedule(org,"clinic",{ contact: patient,professional,service,day,time:"10:00",packageId:"" });
    assert.equal((await clinicWaitlist(org, zone))[0]?.matches[0]?.id, appointment);
    await assert.rejects(placeClinicWaitlist(other, entry.id, appointment, zone), /compatível/);
    await placeClinicWaitlist(org, entry.id, appointment, zone);
    assert.equal((await clinicWaitlist(org, zone)).length, 0);
    assert.deepEqual(await clinicIndicators(org, today, zone), { visits: 0, missed: 0, capacity: 7 * 9 * 3600, occupied: 30 * 60 });
    await db`update vertical_appointment set starts_at=now()-interval '2 hours',
      ends_at=now()-interval '90 minutes',status='no_show' where organization_id=${org} and module='clinic' and id=${appointment}`;
    assert.deepEqual(await clinicIndicators(org, today, zone), { visits: 1, missed: 1, capacity: 7 * 9 * 3600, occupied: 0 });
    console.log("Clínicas: ficha, isolamento, lista de espera e indicadores validados.");
  } finally {
    await db`delete from organization where id in (${org},${other})`;
    await db.end();
  }
}
void run();
