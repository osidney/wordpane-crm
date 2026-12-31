import { afterAll, afterEach, describe, it, expect, vi } from "vitest";
import postgres from "postgres";
import { dayIsoInTz, labelInTz, timeInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { requestedSlot } from "@/server/agenda/agent-booking";
import * as availability from "@/server/agenda/availability";
import { isBookingFollowup } from "@/server/agenda/booking-preference";
import * as offers from "@/server/agenda/offers";
import * as settings from "@/server/agenda/settings";
import * as moduleActive from "@/server/agenda/module-active";
import { bookingLinkButtons } from "@/server/agenda/meeting-message";
import { acceptance, reserveRequestedMeeting, prepare, confirm, type Challenge } from "@/server/ai/team-confirm";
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

describe("Outros horários na conversa do WhatsApp", () => {
  const actor = { organizationId: "org", userId: "owner", role: "owner" as const };
  const agent = agentSchema.parse({
    id: "a", name: "Lia", enabled: true, role: "Agenda", tone: "", model: "", knowledge: "",
    instructions: "", cost: 0, permissions: ["booking"],
    policy: { bookingMode: "text", bookingCount: 3, automatic: ["booking"] },
  });
  const timezone = "America/Sao_Paulo";
  const first = [
    zonedWallClockToUtc("2027-01-02", "10:45", timezone)!.toISOString(),
    zonedWallClockToUtc("2027-01-04", "17:30", timezone)!.toISOString(),
    zonedWallClockToUtc("2027-01-05", "17:30", timezone)!.toISOString(),
  ];
  const question = "Só tem esses horários?";

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function calendar(rounds: number, stepMinutes = 30) {
    vi.spyOn(moduleActive, "calendarModuleActive").mockResolvedValue(true);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T15:00:00Z") });
    const candidates = first.flatMap(start => Array.from({ length: rounds }, (_, i) => {
      const ms = Date.parse(start) + i * stepMinutes * 60_000;
      return { startUtc: new Date(ms).toISOString(), endUtc: new Date(ms + 30 * 60_000).toISOString() };
    }));
    const slots = availability.filterFreeSlots(candidates, [], { now: new Date(), timezone, minNoticeHours: 0 });
    vi.spyOn(settings, "getSettings").mockResolvedValue({ ...settings.DEFAULT_CALENDAR_SETTINGS, timezone });
    vi.spyOn(availability, "computeAvailability").mockResolvedValue(slots);
    const saved = vi.spyOn(offers, "replaceOffers").mockResolvedValue(undefined);
    return { saved, slots };
  }

  async function ask(text: string, previous?: Challenge, until = Date.now() + 15 * 60_000) {
    if (previous) {
      expect(acceptance(previous, text)).toBeNull();
      expect(isBookingFollowup(text), text).toBe(true);
    }
    const answer = await prepare(actor, "chat", "booking", agent, text,
      previous && { challenge: previous, until });
    expect(answer?.challenge?.action).toBe("booking");
    if (previous) expect(answer?.reply).toMatch(/\bdia\b[^?.\n]*(?:horário|hora|período)[^?.\n]*\?/i);
    return { challenge: answer!.challenge!, reply: answer!.reply };
  }

  it("mostra três novas opções a cada pedido, sem voltar às listas anteriores", async () => {
    const { slots } = calendar(4);
    const initial = await ask("Quero agendar uma reunião");
    let challenge = initial.challenge;
    expect(challenge.slots).toEqual(first);
    for (const slot of first) expect(initial.reply).toContain(labelInTz(slot, timezone));
    const shown = new Set(first);
    for (const text of [question, "Tem mais opções?", question]) {
      const next = await ask(text, challenge);
      challenge = next.challenge;
      expect(challenge.slots).toHaveLength(3);
      for (const old of shown) expect(next.reply).not.toContain(labelInTz(old, timezone));
      for (const slot of challenge.slots!) {
        expect(shown.has(slot)).toBe(false);
        expect(next.reply).toContain(labelInTz(slot, timezone));
        shown.add(slot);
      }
      expect(acceptance(challenge, "2")).toBe(challenge.slots![1]);
    }
    expect(shown).toEqual(new Set(slots.map(slot => slot.startUtc)));
  });

  async function laterOnMonday() {
    calendar(3, 45);
    const initial = await ask("Quais horários disponíveis?");
    expect(initial.challenge.slots).toEqual(first);
    const { challenge } = await ask("Na segunda tem horário mais tarde?", initial.challenge);
    expect(challenge.slots).toEqual(["2027-01-04T21:15:00.000Z", "2027-01-04T22:00:00.000Z"]);
    return challenge;
  }

  it("aceita o pedido de marcar às 19h entre as duas opções de segunda, sem buscar outra lista", async () => {
    const later = await laterOnMonday();
    for (const text of ["Marca na segunda às 19?", "Não marca na segunda às 19",
      "Marca na segunda às 18:15 ou às 19", "Pode ser esse horário msm"]) {
      expect(acceptance(later, text), text).toBeNull();
    }
    expect(acceptance(later, "Marca na segunda às 19")).toBe("2027-01-04T22:00:00.000Z");
    expect(availability.computeAvailability).toHaveBeenCalledTimes(2);
  });

  it("confirma uma referência à única opção atual e não confunde com o horário anterior", async () => {
    const later = await laterOnMonday();
    const single = await prepare(actor, "chat", "booking", agent, "Segunda às 19?", {
      challenge: later, until: Date.now() + 900_000,
    });
    const choice = single!.challenge!;
    expect(choice.slots).toEqual(["2027-01-04T22:00:00.000Z"]);
    expect(choice.earlier?.slots).toEqual(["2027-01-04T21:15:00.000Z"]);
    for (const text of ["Pode ser esse horário msm?", "Esse horário não serve", "Não, pode ser outro?"]) {
      expect(acceptance(choice, text), text).toBeNull();
    }
    expect(acceptance(choice, "Pode ser esse horário msm")).toBe("2027-01-04T22:00:00.000Z");
    expect(acceptance(choice, "Sim")).toBeNull();
    const clarification = await prepare(actor, "chat", "booking", agent, "Esse mesmo?", {
      challenge: choice, until: Date.now() + 900_000,
    });
    expect(clarification?.reply).toContain("Quer confirmar?");
    expect(acceptance(clarification!.challenge!, "Sim, por favor!")).toBe(choice.slots![0]);
    expect(acceptance(clarification!.challenge!, "Sim?")).toBeNull();
    expect(acceptance(clarification!.challenge!, "Sim, mas pode ser mais tarde?")).toBeNull();

    const exhausted = await ask("Mais horários na segunda?", choice);
    expect(exhausted.challenge.slots).toEqual([]);
    expect(exhausted.challenge.earlier?.slots).toEqual(choice.slots);
    expect(acceptance(exhausted.challenge, "Pode ser esse horário msm")).toBeNull();
  });

  it("pergunta só o que falta quando a preferência já foi informada", async () => {
    calendar(2);
    const initial = await ask("Quais horários disponíveis?");
    const check = async (text: string) => (await prepare(actor, "chat", "booking", agent, text,
      { challenge: initial.challenge, until: Date.now() + 900_000 }))?.reply;
    expect(await check("Prefiro sábado")).toContain("Qual horário");
    expect(await check("Prefiro à tarde")).toContain("Qual dia");
    expect(await check("Prefiro sábado de manhã")).toContain("Alguma dessas opções");
    expect(await check("Pode ser sábado às 10:45?")).not.toContain("Tem preferência");
  });

  it("não consulta vagas nem emite convite quando o módulo está desligado", async () => {
    calendar(2);
    vi.mocked(moduleActive.calendarModuleActive).mockResolvedValue(false);
    const answer = await prepare(actor, "chat", "booking", agent, "Me envia o link da agenda?");
    expect(answer?.challenge).toBeUndefined();
    expect(answer?.reply).toContain("indisponível");
    expect(answer?.reply).not.toContain("http");
    expect(availability.computeAvailability).not.toHaveBeenCalled();
  });

  it("preserva o modo só por mensagem e responde sem repetir as vagas se o link não estiver disponível", async () => {
    calendar(2);
    const initial = await ask("Quais os horários?");
    const link = await ask("Me envia o link da agenda?", initial.challenge);
    expect(link.reply).toContain("Podemos combinar");
    expect(link.challenge.share).toBeUndefined();
    expect(link.challenge.slots).toEqual([]);
    const next = await ask("Próximos horários", link.challenge);
    expect(next.challenge.slots).toHaveLength(3);
    for (const slot of first) expect(next.challenge.slots).not.toContain(slot);
  });

  it("usa horários por conversa quando o conector não suporta o convite", async () => {
    calendar(2);
    vi.mocked(settings.getSettings).mockResolvedValue({ ...settings.DEFAULT_CALENDAR_SETTINGS, timezone, connector:"zoom" });
    const answer = await prepare(actor, "chat", "booking",
      { ...agent, policy: { ...agent.policy, bookingMode: "link" } }, "quero agendar");
    expect(answer?.reply).toContain("Podemos combinar");
    expect(answer?.challenge?.slots).toHaveLength(3);
    expect(answer?.challenge?.share).toBeUndefined();
  });

  it("ao esgotar as opções, mantém a escolha por dia e hora sem renovar o prazo original", async () => {
    const { saved } = calendar(1);
    const initial = await ask("Quero agendar uma reunião");
    expect(initial.challenge.slots).toEqual(first);
    const expires = Date.now() + 15 * 60_000;
    let challenge = initial.challenge;
    for (const text of [question, "Tem mais opções?"]) {
      const next = await ask(text, challenge);
      challenge = next.challenge;
      expect(challenge.slots).toEqual([]);
      for (const slot of first) expect(next.reply).not.toContain(labelInTz(slot, timezone));
      expect(acceptance(challenge, "1")).toBeNull();
      expect(acceptance(challenge, "Pode ser sábado às 10:45?")).toBeNull();
      expect(acceptance(challenge, "Pode ser sábado às 10:45")).toBe(first[0]);
      expect(saved).toHaveBeenLastCalledWith("org", "chat",
        expect.arrayContaining([expect.objectContaining({ startUtc: first[0] })]));
      vi.setSystemTime(Date.now() + 5 * 60_000);
    }
    expect(acceptance(challenge, "Pode ser sábado às 10:45", new Date(expires - 1))).toBe(first[0]);
    expect(acceptance(challenge, "Pode ser sábado às 10:45", new Date(expires))).toBeNull();
  });

  it("lembra quais horários já mostrou sem reativar uma oferta que acabou de vencer", async () => {
    const { saved } = calendar(2);
    const initial = await ask("Quero agendar uma reunião");
    const until = Date.now() + 15 * 60_000;
    vi.setSystemTime(until + 60_000);
    const { challenge, reply } = await ask(question, initial.challenge, until);
    expect(challenge.slots).toHaveLength(3);
    for (const slot of first) expect(reply).not.toContain(labelInTz(slot, timezone));
    expect(acceptance(challenge, "Pode ser sábado às 10:45")).toBeNull();
    expect(saved.mock.lastCall?.[2].map(slot => slot.startUtc)).toEqual(challenge.slots);
  });
});

const dbUrl = process.env.AGENT_TEST_DB;
// O Drizzle mantém a conexão da primeira chamada em cache até o fim da suíte.
let shared: ReturnType<typeof postgres> | undefined;
afterAll(async () => { await shared?.end(); });
it.skipIf(!dbUrl).each(["o segundo horário", "Pode ser esse horário msm"])(
  "liga mensagem, link assinado, reserva e confirmação única no Postgres com '%s'", async (choice) => {
  if(!dbUrl || new URL(dbUrl).hostname!=="127.0.0.1") throw Error("Somente banco local");
  vi.clearAllMocks();
  const pg = shared ??= postgres(dbUrl, { max: 1, connection: { TimeZone: "UTC" } });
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
    const offer=await prepare(actor,id,"booking",agent,"Pode me mandar o link da agenda e os horários?");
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
    expect(followup?.reply).not.toContain(url);
    expect(followup?.meetingShare).toBeUndefined();
    expect(bookingLinkButtons(offer!.reply, url)?.buttons[0]?.text).toBe("Ver horários");
    const resend = await prepare(actor,id,"booking",agent,"Me envia o link novamente?", {
      challenge: followup!.challenge!, until: Date.now() + 900000,
    });
    expect(resend?.reply).toContain(url);
    expect(resend?.challenge?.slots).toEqual([]);
    expect(resend?.challenge?.earlier?.slots).toEqual(followup?.challenge?.slots);
    expect(resend?.challenge?.seen).toEqual(expect.arrayContaining([...slots, ...followup!.challenge!.slots!]));
    const more = await prepare(actor,id,"booking",agent,"Tem mais horários?", {
      challenge: resend!.challenge!, until: Date.now() + 900000,
    });
    expect(more?.reply).not.toContain(url);
    expect(more?.challenge?.slots).toHaveLength(3);
    for (const slot of more!.challenge!.slots!) expect(resend?.challenge?.seen).not.toContain(slot);
    expect(followup?.challenge?.slots?.some(s => slots.includes(s))).toBe(false);
    expect(followup?.challenge?.earlier?.slots).toEqual(slots);
    expect(await pg`select id from sales_share where organization_id=${org}`).toHaveLength(1);
    const ctx={params:Promise.resolve({token})};
    provider.busy.mockRejectedValueOnce(new Error("indisponível"));
    const failure = await prepare(actor,id,"booking",agent,"Me envia o link da agenda?");
    expect(failure?.reply).toContain("Não consegui consultar");
    expect(failure?.reply).not.toContain("http");
    expect(failure?.challenge).toBeUndefined();
    expect(await pg`select id from sales_share where organization_id=${org}`).toHaveLength(1);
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
    const zone = "America/Sao_Paulo";
    const selected = more!.challenge!.slots![1]!;
    let current = more!.challenge!;
    if (choice === "Pode ser esse horário msm") {
      const day = dayIsoInTz(new Date(selected), zone).split("-").reverse().join("/");
      const follow = await prepare(actor, id, "booking", agent, `Tem horário ${day} às ${timeInTz(selected, zone)}?`, {
        challenge: current, until: Date.now() + 900_000,
      });
      current = follow!.challenge!;
      expect(current.slots).toEqual([selected]);
      expect(current.earlier?.slots).toHaveLength(2);
      expect(current.share).toBe(challenge.share);
    }
    await reply(current, choice);
    expect(provider.create).toHaveBeenCalledTimes(1);
    expect(await pg`select id from booking where organization_id=${org} and scheduled_at=${selected}::timestamptz`).toHaveLength(1);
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
    expect(move?.challenge?.change?.start).toBe(more?.challenge?.slots?.[1]);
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
    delete db.__wordpanecrmSql;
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
