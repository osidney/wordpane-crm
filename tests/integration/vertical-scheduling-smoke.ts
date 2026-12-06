import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { addDaysISO,dayIsoInTz } from "@/lib/time/slots";
import { availableScheduleSlots,bookSchedule,createProfessional,createSchedulePackage,createScheduleService,scheduleAppointments,
  scheduleCatalog,schedulePackages,updateScheduleAppointment } from "@/server/vertical-scheduling/service";

async function run() {
  assert.ok(["127.0.0.1","localhost"].includes(new URL(process.env.DATABASE_URL??"").hostname),"Use um banco isolado local.");
  const db=getSql();
  const id=randomUUID(), org="vertical-qa-"+id, other=org+"-other", a=id+"-a", b=id+"-b";
  try {
    await db`insert into organization(id,name) values(${org},'Academia de testes'),(${other},'Outra empresa')`;
    await db`insert into contact(id,organization_id,wa_identity,name) values
      (${a},${org},${a},'Joana de teste'),(${b},${org},${b},'Bruno de teste')`;
    await createProfessional(org,"barber",{name:"Profissional",specialization:"Corte",location:"Centro",opens:"09:00",closes:"18:00",weekdays:[1,2,3,4,5,6,7]});
    await createScheduleService(org,"barber",{name:"Corte",duration:30,price:55});
    const {professionals,services}=await scheduleCatalog(org,"barber");
    const professional=professionals[0]!.id,service=services[0]!.id;
    const day=addDaysISO(dayIsoInTz(new Date(),"America/Sao_Paulo"),1);
    const outcome=await Promise.allSettled([a,b].map(contact=>bookSchedule(org,"barber",{contact,professional,service,day,time:"10:00",packageId:""})));
    assert.equal(outcome.filter(value=>value.status==="fulfilled").length,1);
    const slots=await availableScheduleSlots(org,"barber",professional,service,a,day);
    assert.ok(!slots.includes("10:00")&&slots.includes("10:30"));
    await assert.rejects(bookSchedule(org,"clinic",{contact:a,professional,service,day,time:"11:00",packageId:""}),/indisponível/);
    await assert.rejects(bookSchedule(org,"barber",{contact:a,professional,service,day,time:"08:00",packageId:""}),/expediente/);
    await createSchedulePackage(org,"barber",{contact:a,service,total:1,expires:""});
    const [p]=await schedulePackages(org,"barber",a);
    assert.ok(p);
    const appointment=await bookSchedule(org,"barber",{contact:a,professional,service,day,time:"13:00",packageId:p.id});
    await assert.rejects(bookSchedule(org,"barber",{contact:a,professional,service,day,time:"14:00",packageId:p.id}),/indisponível/);
    await assert.rejects(updateScheduleAppointment(org,"barber",appointment,"cancelled",b),/indisponível/);
    await db`update vertical_appointment set starts_at=now()-interval '1 hour',ends_at=now()-interval '30 minutes'
      where organization_id=${org} and module='barber' and id=${appointment}`;
    await Promise.all([updateScheduleAppointment(org,"barber",appointment,"done"),updateScheduleAppointment(org,"barber",appointment,"done")]);
    assert.equal((await schedulePackages(org,"barber",a))[0]?.used,1);
    assert.equal((await scheduleAppointments(other,"barber",{contact:a})).length,0);
    console.log("Agenda por profissional: expediente, capacidade concorrente, saldo de pacote e isolamento confirmados.");
  } finally {
    await db`delete from organization where id in (${org},${other})`;
    await db.end();
  }
}
void run();
