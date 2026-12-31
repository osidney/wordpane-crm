import { it, expect, vi } from "vitest";
import postgres from "postgres";
import { dayIsoInTz, timeInTz } from "@/lib/time/slots";
import { requestedSlot } from "@/server/agenda/agent-booking";
import { reserveRequestedMeeting, prepare, confirm } from "@/server/ai/team-confirm";
import { agentSchema } from "@/lib/agent-team";
import { GET, POST } from "@/app/api/public/sales/[token]/route";
import { shareToken } from "@/server/sales/shares";

const provider = vi.hoisted(() => ({
  move: vi.fn(async()=>{}), cancel: vi.fn(async()=>{}),
  busy: vi.fn(async () => [] as {startUtc:string;endUtc:string}[]),
  create: vi.fn(async () => ({ externalId:"event", joinUrl:"https://meet.example.invalid/test" })),
}));
vi.mock("@/server/agenda/connectors/google",()=>({listGoogleBusy:provider.busy}));
vi.mock("@/server/agenda/connectors",()=>({bindConnector:async()=>({createMeeting:provider.create, updateMeeting:provider.move, deleteMeeting:provider.cancel})}));
vi.mock("@/server/agenda/flag",()=>({agendaEnabled:()=>true}));
vi.mock("@/server/oauth/puerta",()=>({mismoOrigen:()=>true}));
vi.mock("@/lib/env",()=>({getEnv:()=>({APP_BASE_URL:"https://local.invalid",ENCRYPTION_KEY:Buffer.alloc(32,9).toString("base64")})}));
vi.mock("@/server/events/bus",()=>({publish:vi.fn()}));

const dbUrl = process.env.AGENT_TEST_DB;
it.skipIf(!dbUrl)("liga mensagem, link assinado, reserva e confirmação única no Postgres",async()=>{
  if(!dbUrl || new URL(dbUrl).hostname!=="127.0.0.1") throw Error("Somente banco local");
  const pg=postgres(dbUrl,{max:1});
  const db=globalThis as typeof globalThis & {__wordpanecrmSql?:typeof pg};
  db.__wordpanecrmSql=pg;
  const org=crypto.randomUUID(), id=crypto.randomUUID(), user=crypto.randomUUID();
  const actor={organizationId:org,userId:user,role:"owner" as const};
  try {
    await pg`insert into organization(id,name) values(${org},'Teste')`;
    await pg`insert into contact(wa_identity,id,organization_id,name) values('1234',${id},${org},'Cliente')`;
    await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
    await pg`insert into pipeline_stage(id,organization_id,name,position) values(${id},${org},'Entrada',1)`;
    await pg`insert into lead(id,organization_id,contact_id,stage_id) values(${id},${org},${id},${id})`;
    const hours=Object.fromEntries(["mon","tue","wed","thu","fri","sat","sun"].map(d=>[d,[{start:"09:00",end:"18:00"}]]));
    await pg`insert into calendar_settings(id,organization_id,weekly_hours,connector,timezone,min_notice_hours)
      values(${id},${org},${JSON.stringify(hours)}::text::jsonb,'google','America/Sao_Paulo',24)`;
    const agent=agentSchema.parse({id:"a",name:"Lia",enabled:true,role:"Agenda",tone:"",model:"",knowledge:"",instructions:"",cost:0,permissions:["booking"],policy:{bookingMode:"both",bookingNotice:48,bookingCount:3,automatic:["booking"]}});
    const offer=await prepare(actor,id,"booking",agent,"quero agendar");
    const challenge=offer!.challenge!;
    const slots=challenge.slots!;
    expect(slots).toHaveLength(3);
    expect(Date.parse(slots[0]!)).toBeGreaterThanOrEqual(Date.now()+48*3600000-1000);
    const token=shareToken(challenge.share!);
    const url="https://local.invalid/api/public/sales/"+token;
    expect(offer?.reply).toContain(url);
    const followup = await prepare(actor,id,"booking",agent,"Tem outras opções?", {
      challenge, until: Date.now() + 900000,
    });
    expect(followup?.challenge?.share).toBe(challenge.share);
    expect(followup?.challenge?.slots?.some(s => slots.includes(s))).toBe(false);
    expect(followup?.challenge?.earlier?.slots).toEqual(slots);
    expect(await pg`select id from sales_share where organization_id=${org}`).toHaveLength(1);
    const ctx={params:Promise.resolve({token})};
    provider.busy.mockRejectedValueOnce(new Error("indisponível"));
    expect((await GET(new Request(url),ctx)).status).toBe(503);
    const page=await GET(new Request(url),ctx);
    expect(page.status).toBe(200);
    const post=(slot:string)=>POST(new Request(url,{method:"POST",body:new URLSearchParams({slot})}),ctx);
    provider.busy.mockResolvedValueOnce([{startUtc:slots[0]!,endUtc:slots[1]!}]);
    expect((await post(slots[0]!)).status).toBe(409);
    expect(provider.create).not.toHaveBeenCalled();
    async function reply(challenge: NonNullable<NonNullable<Awaited<ReturnType<typeof prepare>>>["challenge"]>, text:string) {
      const seed=crypto.randomUUID();
    const turn=crypto.randomUUID(), mid=crypto.randomUUID();
    await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${seed},${org},${id},'in','agendar')`;
    await pg`insert into agent_turn(id,organization_id,conversation_id,message_id,revision,mode,stage,channel,reason,state,result,sent_at)
      values(${turn},${org},${id},${seed},1,'auto',${id},'whatsapp','','sent',${JSON.stringify({challenge})}::text::jsonb,clock_timestamp())`;
    await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${mid},${org},${id},'in',${text})`;
    await confirm(actor,id,mid,turn,challenge,text);
    }
    await reply(followup!.challenge!,"o segundo horário");
    await post(slots[2]!);
    expect(provider.create).toHaveBeenCalledTimes(1);
    expect(await pg`select id from booking where organization_id=${org}`).toHaveLength(1);
    expect(await pg`select id from scheduled_chat where organization_id=${org}`).toHaveLength(0);
    expect(await pg`select 1 from meeting_notice where organization_id=${org} and channel='chat' and status='pending'`).toHaveLength(1);
    const alreadyBooked = await prepare(actor,id,"booking",agent,"Mais opções?", {
      challenge: followup!.challenge!, until: Date.now() + 900000,
    });
    expect(alreadyBooked?.challenge).toBeUndefined();
    expect(alreadyBooked?.reply).toContain(url);
    expect(await prepare(actor,id,"booking",agent,"quero cancelar")).toBeNull();
    const edit={...agent,policy:{...agent.policy,bookingCancel:true,bookingReschedule:true}};
    const move=await prepare(actor,id,"booking",edit,"quero reagendar");
    expect(move?.challenge?.change?.kind).toBe("move");
    expect(move?.challenge?.change?.start).toBe(followup?.challenge?.slots?.[1]);
    const afternoon=await prepare(actor,id,"booking",edit,"à tarde",{
      challenge:move!.challenge!, until:Date.now()+900000,
    });
    expect(afternoon?.challenge?.change).toEqual(move?.challenge?.change);
    await reply(afternoon!.challenge!,"1");
    expect(provider.move).toHaveBeenCalledTimes(1);
    expect(provider.create).toHaveBeenCalledTimes(1);
    const cancel=await prepare(actor,id,"booking",edit,"quero cancelar");
    expect(cancel?.challenge?.change?.start).toBe(afternoon!.challenge!.slots![0]);
    await reply(cancel!.challenge!,"CANCELAR "+cancel!.challenge!.code);
    expect(provider.cancel).toHaveBeenCalledTimes(1);
    expect(await pg`select id from booking where organization_id=${org} and status='cancelada'`).toHaveLength(1);
    const zone = "America/Sao_Paulo";
    const slot = slots[0]!;
    const date = dayIsoInTz(new Date(slot), zone).split("-").reverse().join("/");
    const command = "Quero agendar uma reunião para " + date + " às " + timeInTz(slot, zone);
    const direct = (text: string) => reserveRequestedMeeting(actor, id, agent, text, async () => true);
    expect(await direct(command + "?")).toBeNull();
    expect(await direct("Não " + command)).toBeNull();
    expect(await direct("Marque uma reunião para amanhã às 10h")).toBeNull();
    await expect(reserveRequestedMeeting(actor, id, agent, command, async () => false)).rejects.toThrow("stale");
    provider.busy.mockResolvedValueOnce([{ startUtc:slot, endUtc: slots[1]! }]);
    expect(await direct(command)).toBeNull();
    expect(await direct(command)).toContain("Reunião confirmada");
    expect(await direct(command)).toBeNull();
    expect(await pg`select id from booking where organization_id=${org} and status='agendada'`).toHaveLength(1);
  } finally {
    await pg`delete from organization where id=${org}`;
    await pg.end(); delete db.__wordpanecrmSql;
  }
});

it("resolve o pedido pelo fuso da agenda sem escolher pelo cliente", () => {
  const now = new Date("2026-12-18T01:00:00Z");
  const slots = ["2026-12-18T17:00:00Z","2026-12-19T17:00:00Z"];
  const resolve = (text: string) => requestedSlot(slots, "America/Sao_Paulo", text, now);
  expect(resolve("Agende amanhã às 14h")).toBe(slots[0]);
  expect(resolve("Marque uma reunião para 19/12 às 14:00")).toBe(slots[1]);
  for (const text of ["Agende 18/12 às 14h?", "Agende 18/12 às 14h ou 15h", "Agende 18/12/2027 às 14h", "14h", "Exemplo: agende amanhã às 14h"]) expect(resolve(text)).toBeNull();
});
