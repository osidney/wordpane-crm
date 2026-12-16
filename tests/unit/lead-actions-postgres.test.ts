import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { GET, PUT } from "@/app/api/pipeline/leads/[id]/next-action/route";
import { GET as board } from "@/app/api/pipeline/board/route";
import { PATCH } from "@/app/api/pipeline/action-reminders/route";
import { agendaEntries } from "@/server/agenda/events";
import { personalCommitments } from "@/server/tasks/commitments";

const org = randomUUID(), user = randomUUID(), owner = randomUUID(), id = randomUUID();
vi.mock("@/server/branding", () => ({getBranding: async () => ({currency:"BRL"})}));
vi.mock("@/server/funnels/settings", () => ({funnelDirectory: async () => []}));
vi.mock("@/server/uazapi/settings", () => ({uazDirectory: async () => new Map()}));
vi.mock("@/server/agenda/flag", () => ({agendaEnabled: () => true}));
vi.mock("@/lib/env", () => ({getEnv: () => ({ DATABASE_URL: process.env.PIPELINE_TEST_DB })}));
vi.mock("@/lib/auth/session", () => ({requireSession: async () => ({organizationId:org,userId:user,role:"owner"})}));
vi.mock("@/server/agenda/settings", () => ({getSettings: async () => ({timezone:"UTC"})}));

const url = new URL(process.env.PIPELINE_TEST_DB || "postgres://localhost/unused");
it.runIf(url.hostname === "127.0.0.1" && /^\/qa_crm_\w+$/.test(url.pathname))(
  "preserva ações, responsáveis, lembretes e vínculos ao reordenar e concluir",
  async () => {
    const sql = getSql(), ctx = {params:Promise.resolve({id})};
    const path = "http://localhost/api/pipeline/leads/"+id+"/next-action";
    const save = (version:number,target:string,title?:string,day=2,member=owner) =>
      PUT(new Request(path,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        version,target,action:title ? {title,due:"2030-01-0"+day+"T14:00:00.000Z",owner:member,reminderMinutes:30} : null,
      })}),ctx).then(r=>r.status);
    const read = async () => (await (await GET(new Request(path),ctx)).json()).lead;
    try {
      await sql`insert into organization(id,name) values (${org},'QA')`;
      await sql`insert into "user"(id,name,email) values (${user},'Ana',${user+"@example.invalid"})`;
      await sql`insert into member(id,user_id,organization_id) values (${owner},${user},${org})`;
      await sql`insert into contact(id,organization_id,wa_identity,name) values (${id},${org},${id},'Cliente QA')`;
      await sql`insert into pipeline_stage(id,organization_id,name,position) values (${id},${org},'QA',1)`;
      await sql`insert into lead(id,organization_id,stage_id,contact_id,next_action,next_owner,next_due)
        values (${id},${org},${id},${id},'Retorno',${owner},'2030-01-03 14:00')`;
      expect(await save(0,"new","Inválida",1,randomUUID())).toBe(422);
      expect(await save(0,"new","Proposta")).toBe(200);
      const lead = await read();
      expect(lead.nextAction).toBe("Proposta");
      expect(lead.additionalActions).toMatchObject([{nextAction:"Retorno",nextDue:"2030-01-03T14:00:00.000Z"}]);
      const extra = lead.additionalActions[0].id;
      const dashboard = await (await board()).json();
      expect(dashboard.leads).toMatchObject([{id, nextAction:"Proposta", additionalActions:lead.additionalActions, canSchedule:true}]);
      expect(await save(1,randomUUID())).toBe(409);
      expect(await save(1,extra,"Retorno revisado",4)).toBe(200);
      const events = await agendaEntries(org,"2030-01-01","2030-01-05","UTC","action");
      expect(events.map(e=>e.leadId)).toEqual([id,id]);
      expect(new Set(events.map(e=>e.id)).size).toBe(2);
      const {items} = await personalCommitments(org,user,"2030-01-01","2030-01-05");
      expect(items.map(i=>i.href)).toEqual(Array(2).fill("/pipeline?oferta="+id));
      const dismissed = await PATCH(new Request("http://localhost/api/pipeline/action-reminders",{
        method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({leadId:id,id:extra,version:2}),
      }));
      expect(dismissed.status).toBe(204);
      expect((await Promise.all([save(2,"current"),save(2,"current")])).sort()).toEqual([200,409]);
      expect((await read()).nextAction).toBe("Retorno revisado");
      expect((await sql`select reminder_seen_version from lead where id=${id}`)[0]?.reminder_seen_version).toBe(3);
      expect(await save(3,"new","Outra",5)).toBe(200);
      expect(await save(4,(await read()).additionalActions[0].id)).toBe(200);
      expect(await save(5,"current")).toBe(200);
      expect(await read()).toMatchObject({nextAction:null,additionalActions:[]});
      expect(await save(6,"new","Terceira",3)).toBe(200);
      expect(await save(7,"new","Quarta",4)).toBe(200);
      expect(await save(8,"new","Primeira",1)).toBe(200);
      const saved = await read();
      expect(saved.additionalActions).toMatchObject([{nextAction:"Terceira"},{nextAction:"Quarta"}]);
      expect(await save(9,saved.additionalActions[1].id,"Segunda",2)).toBe(200);
      expect(await save(10,"current","Última",5)).toBe(200);
      expect(await read()).toMatchObject({nextAction:"Segunda",additionalActions:[{nextAction:"Terceira"},{nextAction:"Última"}]});
    } finally {
      await sql`delete from organization where id=${org}`;
      await sql`delete from "user" where id=${user}`;
    }
  },
);
