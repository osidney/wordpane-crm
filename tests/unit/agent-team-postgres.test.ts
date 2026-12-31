import { addDaysISO, dayIsoInTz, labelInTz, timeInTz, todayInTz, weekdayKeyOf, zonedWallClockToUtc } from "@/lib/time/slots";
import * as supervisor from "@/app/api/agent/supervisor/route";
import {runLearning,learningStats} from "@/server/ai/learning-lab";
import { auditTurn } from "@/server/ai/supervisor-audit";
import { confirm, acceptance, type Challenge } from "@/server/ai/team-confirm";
import { getOffers } from "@/server/agenda/offers";
import { encryptSecret } from "@/lib/crypto";
const book=vi.hoisted(()=>vi.fn());
const google = vi.hoisted(() => ({
  busy: vi.fn(async () => [] as { startUtc: string; endUtc: string }[]),
  create: vi.fn(async () => ({ externalId: "event", joinUrl: "https://meet.example.invalid/test" })),
}));
vi.mock("@/server/agenda/connectors/google", () => ({ listGoogleBusy: google.busy }));
vi.mock("@/server/agenda/connectors", () => ({
  bindConnector: async () => ({ createMeeting: google.create }),
}));
vi.mock("@/server/agenda/flag",()=>({agendaEnabled:()=>true}));
vi.mock("@/server/agenda/service", async (original) => ({
  ...(await original<typeof import("@/server/agenda/service")>()),
  createSessionBooking: book,
}));
const billing = vi.hoisted(() =>
  vi.fn(async () => Response.json({ issued: true })),
);
vi.mock("@/server/ai/authorized-billing", () => ({
  authorizedBilling: billing,
}));
import { afterAll, it, expect, vi } from "vitest";
import postgres from "postgres";
import { configSchema } from "@/lib/agent-team";
import { save, published, context, directory } from "@/server/ai/team-store";
import {
  alertIncident,
  dismissIncident,
  incidentNotices,
} from "@/server/ai/supervisor-alerts";
import { handleTeam, valid } from "@/server/ai/team-engine";
import { upsertFicha } from "@/server/bot/ficha";
import { moverEtapaPorElCerebro } from "@/server/bot/stage";
import type { EventoDespacho } from "@/server/brains/contract";
import {
  GET as waitList,
  POST as changeWait,
} from "@/app/api/agent/waits/route";
import { POST as reviewFlow } from "@/app/api/agent/flow-review/route";
import { failureReason } from "@/server/ai/team-actions";
import { refreshWait } from "@/server/ai/team-wait";
import {
  collectLearning,
  listLearning,
  reviewLearning,
} from "@/server/ai/team-learning";
import * as comparisons from "@/app/api/agent/comparisons/route";
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL:"https://agenda.example.invalid", ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64") }),
}));
import {
  GET as teamReport,
  POST as teamPost,
} from "@/app/api/agent/team/route";
const session = vi.hoisted(() => ({
  organizationId: "",
  role: "owner",
  userId: "",
}));
vi.mock("@/lib/api", () => ({
  parseBody: async (
    req: Request,
    schema: { parse: (v: unknown) => unknown },
  ) => ({ ok: true, data: schema.parse(await req.json()) }),
  apiError: (status: number) => new Response(null, { status }),
  withAuth:
    (handler: (s: typeof session, r: Request) => Promise<Response>) =>
    (req: Request) =>
      handler(session, req),
}));
const sent = vi.hoisted(() => vi.fn());
const invite = vi.hoisted(() => vi.fn(async (_input:unknown)=>{}));
vi.mock("@/server/agenda/meeting-email",async original=>({
  ...await original<typeof import("@/server/agenda/meeting-email")>(),sendMeetingEmail:invite,
}));
const reply = vi.hoisted(() =>
  vi.fn(async () => ({
    ok: true,
    data: { reply: "Olá!", summary: "Resumo", action: "none", detail: "" },
  })),
);
vi.mock("@/server/inbox/send", () => ({ sendText: sent }));
vi.mock("@/server/bot/ficha", { spy: true });
vi.mock("@/server/bot/stage", { spy: true });
vi.mock("@/server/ai/voice-reply", () => ({ replyWithConfiguredVoice: sent }));
vi.mock("@/lib/ai", () => ({ chatJson: reply }));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/server/analytics/period", async (original) => ({
  ...(await original<typeof import("@/server/analytics/period")>()),
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/server/uazapi/settings", () => ({ uazEnabled: () => true }));
const url = process.env.AGENT_TEST_DB;
// Drizzle mantém o cliente em cache durante toda a suíte.
let shared: ReturnType<typeof postgres> | undefined;
afterAll(async () => { await shared?.end(); });
it.skipIf(!url).each([
  "publicação, modos, concorrência e intervenção humana",
  "link da agenda interna, retomada de horários e reenvio com o mesmo convite",
  "pedido de link sem ativação da Agenda",
  "avanço automático",
  "avanço direto",
  "avanço após qualificação",
  "avanço em funil manual",
  "avanço sem o campo Nicho",
  "avanço recusado seguido de nova mensagem",
  "avanço recusado com promessa",
  "avanço sob revisão",
  "erro do provedor",
  "menção em agendamento",
  "reserva direta",
  "reserva com envio após avançar para fora da etapa do agente",
  "convite pelo endereço informado após reserva",
  "consulta de dias úteis e escolha por extenso de um sábado oferecido antes",
  "outras opções no sábado à tarde e confirmação pelo número da nova lista",
  "pedido informal para marcar na segunda às 19",
  "aceite da única opção por referência",
  "citação de outra oferta exige escolha explícita",
  "escolha ambígua mantém a numeração e o prazo",
  "esclarecimento não renova a oferta vencida",
  "esgotamento dos horários de sábado de manhã sem confirmar um número antigo",
  "oferta vencida, vaga ocupada e mudança de assunto para preço",
  "recuperação comercial",
  "preço de catálogo e revisão",
  "comparação de pacotes em uma prospecção em andamento",
])(
  "%s com PostgreSQL isolado",
  async (scenario) => {
    vi.clearAllMocks();
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Use um banco local descartável");
    const pg = shared ??= postgres(url, { max: 1 });
    const db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    const org = crypto.randomUUID(),
      user = crypto.randomUUID(),
      id = crypto.randomUUID();
    db.__wordpanecrmSql = pg;
    session.organizationId = org;
    session.userId = user;
    try {
      await pg`insert into organization(id,name) values(${org},'Empresa teste')`;
      await pg`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.invalid"})`;
      await pg`insert into agent_profile(id,organization_id,enabled) values(${id},${org},true)`;
      await pg`insert into contact(wa_identity,id,organization_id,name) values('1234',${id},${org},'Teste')`;
      await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
      await pg`insert into uazapi_credentials(organization_id,base_url,instance_id,instance_name,token_cipher,token_iv,token_tag,connected) values(${org},'https://example.invalid',${id},'Teste','x','x','x',true)`;
      const c = await context(org, id);
      expect(c?.live).toBe(true);
      const team = configSchema.parse({
        enabled: true,
        agents: [
          {
            name: "Lia",
            id: "a",
            role: "Suporte",
            enabled: true,
            tone: "",
            model: "",
            knowledge: "",
            instructions: "",
            cost: 0,
            permissions: ["history"],
          },
        ],
        links: [],
        rules: [
          {
            enabled: true,
            id: "r",
            agent: "a",
            priority: 1,
            keywords: "",
            channel: "",
            stage: "",
            funnel: "",
            from: 0,
            until: 24,
          },
        ],
        channels: {},
      });
      let n = 0;
      async function dispatch(
        mode: "human" | "auto" | "observe" | "copilot",
        expected: string | string[],
        text = "Olá",
      ) {
        team.channels[c!.channel] = mode;
        expect(await save(org, user, n, team)).toBe(true);
        expect(await save(org, user, n, team)).toBe(false);
        n++;
        return receive(expected, text);
      }
      async function receive(expected: string | string[], text: string, quoted?: string) {
        const mid = crypto.randomUUID();
        await pg`insert into message(id,organization_id,conversation_id,direction,text,reply_to_wa_message_id)
          values(${mid},${org},${id},'in',${text},${quoted ?? null})`;
        const e = {
          organization: { id: org },
          conversation: { id },
          dispatchId: mid,
          messages: [{ id: mid, text, type: "text" }],
        } as EventoDespacho;
        const version = await published(org);
        await Promise.all([
          handleTeam(e, version.config, n),
          handleTeam(e, version.config, n),
        ]);
        const [row] =
          await pg`select state from agent_turn where organization_id=${org} and id=${mid}`;
        if (Array.isArray(expected)) expect(expected).toContain(row?.state);
        else expect(row?.state).toBe(expected);
        return mid;
      }
      if (scenario === "comparação de pacotes em uma prospecção em andamento") {
        team.agents[0]!.permissions.push("catalog");
        await pg`insert into settings_module (organization_id, module)
          values (${org}, 'proposals') on conflict do nothing`;
        await pg`insert into proposal_product (id, organization_id, name, unit_cents, description) values
          (gen_random_uuid(), ${org}, 'Plano Aurora', 30000, ''),
          (gen_random_uuid(), ${org}, 'Plano Sol', 45000, '')`;
        // Uma conversa que já recebeu a pergunta automática antes da correção.
        await pg`insert into message(id,organization_id,conversation_id,direction,text,ai_generated,created_at) values
          (${crypto.randomUUID()},${org},${id},'out','Temos o Plano Aurora e o Plano Sol.',true,now()-interval '3 minutes'),
          (${crypto.randomUUID()},${org},${id},'in','Quanto custa?',false,now()-interval '2 minutes'),
          (${crypto.randomUUID()},${org},${id},'out','Qual é o nome completo do produto ou serviço que você quer consultar?',true,now()-interval '1 minute')`;
        const prices = "Plano Aurora custa R$ 300,00.\nPlano Sol custa R$ 450,00.";
        const answer = "Atendemos por videochamada. Qual horário você prefere?";
        for (const text of [prices, answer]) {
          reply.mockResolvedValueOnce({
            ok: true, data: { reply: text, action: "none", summary: "", detail: "" },
          });
        }
        const first = await dispatch("auto", "sent", "Qual o valor?");
        expect((await valid(org, first))?.r.result.sentReply).toBe(prices);
        const firstPrompt = JSON.stringify(reply.mock.calls[0]);
        expect(firstPrompt).toContain("Temos o Plano Aurora e o Plano Sol.");
        expect(firstPrompt).not.toContain("Qual é o nome completo do produto");
        expect(firstPrompt.match(/Qual o valor\?/g)).toHaveLength(1);
        // O transporte é simulado. Persista a saída para o próximo turno da mesma revisão.
        await pg`insert into message(id,organization_id,conversation_id,direction,text,ai_generated)
          values(${crypto.randomUUID()},${org},${id},'out',${prices},true)`;
        const next = await receive("sent", "Como funciona o atendimento?");
        expect((await valid(org, next))?.r.result.sentReply).toBe(answer);
        expect(reply).toHaveBeenCalledTimes(2);
        expect(sent).toHaveBeenCalledTimes(2);
        expect(sent.mock.calls.map(([input]) => input.text)).toEqual([prices, answer]);
        const [state] = await pg`select ai_enabled,handoff_reason from conversation
          where organization_id=${org} and id=${id}`;
        expect(state).toMatchObject({ ai_enabled: true, handoff_reason: null });
        return;
      }
      if (scenario === "preço de catálogo e revisão") {
        team.agents[0]!.permissions.push("catalog");
        await pg`insert into settings_module (organization_id, module)
          values (${org}, 'proposals') on conflict do nothing`;
        await pg`insert into proposal_product (id, organization_id, name, unit_cents, description)
          values (gen_random_uuid(), ${org}, 'Plano Aurora', 30000, ${"Consultoria. ".repeat(25) + "Fidelidade: 6 meses."})`;
        const correct = "Plano Aurora custa R$ 300,00, com fidelidade de 6 meses. Topa um bate-papo de 30 min?";
        reply.mockResolvedValueOnce({ ok: true, data: { reply: correct, action: "none", summary: "", detail: "" } });
        const first = await dispatch("auto", "sent", "Quanto custa o Plano Aurora?");
        expect((await valid(org, first))?.r.result.sentReply).toBe(correct);
        const wrong = { ok:true, data:{ reply:"Plano Aurora por R$ 890,00.", action:"none", summary:"", detail:"" } };
        reply.mockResolvedValueOnce(wrong);
        const second = await dispatch("auto", "sent", "Quanto custa o pacote Plano Aurora?");
        const saved = (await valid(org, second))?.r.result;
        expect(saved.sentReply.replace(/\s/g," ")).toBe("Plano Aurora custa R$ 300,00.");
        expect(saved.commercial).toMatchObject({ reason:"price", resolution:"catalog_price", matched:[] });
        expect(sent).toHaveBeenCalledTimes(2);
        expect(reply).toHaveBeenCalledTimes(2);
        reply.mockResolvedValueOnce(wrong);
        const third = await dispatch("copilot", "pending", "Quanto custa o Plano Aurora?");
        expect((await valid(org, third))?.r.result.commercial.resolution).toBe("catalog_price");
        expect(sent).toHaveBeenCalledTimes(2);
        await pg`update proposal_product set unit_cents=29900 where organization_id=${org}`;
        expect(await valid(org, third)).toBeNull();
        await dispatch("auto", "human", "O que diz o contrato?");
        const [conversation] = await pg`select handoff_reason from conversation where organization_id=${org} and id=${id}`;
        expect(conversation?.handoff_reason).toBe("revisao_documental");
        return;
      }
      if (scenario === "recuperação comercial") {
        reply.mockResolvedValueOnce({ok:true,data:{
          reply:"Preço R$ 879,00.", action:"none", summary:"rascunho recusado", detail:""
        }});
        const first = await dispatch("auto", "sent", "Ainda não temos uma rotina para acompanhar os pedidos");
        const saved = (await valid(org, first))?.r.result;
        expect(saved.commercial).toMatchObject({
          outcome:"blocked", reason:"no_catalog", resolution:"clarification", matched:[]
        });
        expect(saved.sentReply).toContain("?");
        expect(JSON.stringify(saved)).not.toMatch(/879|rascunho recusado/);
        expect(sent).toHaveBeenCalledTimes(1);
        await dispatch("auto", "sent", "Olá?");
        expect(sent).toHaveBeenCalledTimes(2);
        const status = () => pg`select ai_enabled,handoff_reason from conversation where organization_id=${org} and id=${id}`;
        expect((await status())[0]).toMatchObject({ai_enabled:true,handoff_reason:null});
        await dispatch("auto", "human", "Quero um atendente humano agora");
        expect((await status())[0]).toMatchObject({ai_enabled:false,handoff_reason:"cliente"});
        expect(sent).toHaveBeenCalledTimes(2);
        return;
      }
      async function setupBookingDialog(end = "12:15") {
        const zone = "America/Sao_Paulo";
        const today = todayInTz(new Date(), zone);
        const days = 6 - new Date(today + "T12:00:00Z").getUTCDay() || 7;
        const saturday = addDaysISO(today, days);
        const target = zonedWallClockToUtc(saturday, "10:00", zone)!.toISOString();
        const hours = Object.fromEntries(
          ["mon", "tue", "wed", "thu", "fri", "sat"].map(day => [day, [{ start: "10:00", end }]]),
        );
        await pg`insert into member(id,organization_id,user_id,role) values(${user},${org},${user},'owner')`;
        await pg`insert into calendar_settings(id,organization_id,weekly_hours,connector,timezone,slot_minutes,min_notice_hours,max_days_ahead)
          values(${id},${org},${JSON.stringify(hours)}::text::jsonb,'google',${zone},45,0,${days + 5})`;
        // O Google bloqueia tudo até o sábado. Restam três horários de manhã e vários na semana seguinte.
        const startUtc = zonedWallClockToUtc(today, "00:00", zone)!.toISOString();
        google.busy.mockResolvedValue([{ startUtc, endUtc: target }]);
        team.agents[0]!.permissions.push("booking");
        team.agents[0]!.policy = { automatic: ["booking"], bookingMode: "text", bookingCount: 3 };
        const service = await vi.importActual<typeof import("@/server/agenda/service")>("@/server/agenda/service");
        const bookings = () => pg`select extract(epoch from scheduled_at)*1000 as epoch_ms from booking where organization_id=${org}
          and conversation_id=${id} and kind='session'`;
        return { zone, startUtc, target, saturday, service, bookings };
      }
      async function askForAlternatives(period: "de manhã" | "à tarde") {
        const dialog = await setupBookingDialog("18:15");
        const { zone, saturday, bookings } = dialog;
        // Só a primeira consulta depende do modelo. A pergunta seguinte precisa rever a agenda.
        reply.mockResolvedValueOnce({
          ok: true, data: { reply: "Vou consultar a agenda.", action: "booking", summary: "Disponibilidade", detail: "" },
        });
        const first = await dispatch("auto", "sent", "Quais horários disponíveis no sábado " + period + "?");
        const initial: string[] = (await valid(org, first))?.r.result.challenge.slots;
        expect(initial).toHaveLength(3);
        for (const slot of initial) expect(sent.mock.calls[0]?.[0].text).toContain(labelInTz(slot, zone));
        google.busy.mockClear();
        const second = await receive("sent", "Só tem esses horários?");
        expect(reply).toHaveBeenCalledOnce();
        expect(google.busy).toHaveBeenCalled();
        expect(book).not.toHaveBeenCalled();
        expect(await bookings()).toHaveLength(0);
        const current: string[] = (await valid(org, second))?.r.result.challenge?.slots ?? [];
        const answer = sent.mock.calls[1]?.[0].text;
        expect(new Set([...initial, ...current]).size).toBe(initial.length + current.length);
        for (const slot of initial) expect(answer).not.toContain(labelInTz(slot, zone));
        for (const slot of [...initial, ...current]) {
          expect(dayIsoInTz(new Date(slot), zone)).toBe(saturday);
          expect(timeInTz(slot, zone) < "12:00").toBe(period === "de manhã");
        }
        return { ...dialog, current, answer };
      }
      if (scenario === "pedido de link sem ativação da Agenda") {
        expect((await directory(org)).calendarActive).toBe(false);
        await pg`insert into member(id,organization_id,user_id,role) values(${user},${org},${user},'owner')`;
        team.agents[0]!.permissions.push("booking");
        team.agents[0]!.policy = { automatic: ["booking"], bookingMode: "both" };
        await dispatch("auto", "sent", "Me envia o link da agenda?");
        expect(sent.mock.calls[0]?.[0].text).toContain("indisponível");
        expect(sent.mock.calls[0]?.[0].text).not.toContain("http");
        expect(sent.mock.calls[0]?.[0].meetingButtons).toBeUndefined();
        expect(await pg`select id from sales_share where organization_id=${org}`).toHaveLength(0);
        expect(book).not.toHaveBeenCalled();
        expect(reply).not.toHaveBeenCalled();
        return;
      }
      if (scenario === "link da agenda interna, retomada de horários e reenvio com o mesmo convite") {
        const { bookings } = await setupBookingDialog("18:15");
        expect((await directory(org)).calendarActive).toBe(true);
        await pg`update calendar_settings set connector='enlace-fijo' where organization_id=${org}`;
        await pg`insert into pipeline_stage(id,organization_id,name,position) values(${id},${org},'Entrada',1)`;
        await pg`insert into lead(id,organization_id,contact_id,stage_id) values(${id},${org},${id},${id})`;
        team.agents[0]!.policy!.bookingMode = "choice";
        await dispatch("auto", "sent", "Me envia o link da agenda?");
        const invite = sent.mock.calls[0]?.[0].text.match(/https:\/\/\S+/)?.[0];
        expect(invite).toContain("/api/public/sales/");
        expect(sent.mock.calls[0]?.[0].text).not.toMatch(/^1\. /m);
        const first = await receive("sent", "Quais os próximos horários?");
        const slots = (await valid(org, first))?.r.result.challenge.slots as string[];
        expect(slots).toHaveLength(3);
        expect(sent.mock.calls[1]?.[0].text).not.toContain("http");
        expect(reply).not.toHaveBeenCalled();
        await receive("sent", "Qual o endereço de vocês?");
        const next = await receive("sent", "Tem mais horários?");
        const more = (await valid(org, next))?.r.result.challenge.slots as string[];
        expect(new Set([...slots, ...more]).size).toBe(6);
        expect(sent.mock.calls[3]?.[0].text).not.toContain("http");
        await receive("sent", "Pode mandar o link novamente?");
        expect(sent.mock.calls[4]?.[0].text).toContain(invite);
        expect(await pg`select id from sales_share where organization_id=${org}`).toHaveLength(1);
        expect(await bookings()).toHaveLength(0);
        expect(reply).toHaveBeenCalledOnce();
        return;
      }
      if (scenario === "pedido informal para marcar na segunda às 19" ||
          scenario === "aceite da única opção por referência" ||
          scenario === "citação de outra oferta exige escolha explícita") {
        const { zone, saturday, bookings, service } = await setupBookingDialog();
        const hours = { sat: [{ start: "10:45", end: "11:30" }],
          mon: [{ start: "17:30", end: "19:45" }], tue: [{ start: "17:30", end: "18:15" }] };
        await pg`update calendar_settings set weekly_hours=weekly_hours || ${JSON.stringify(hours)}::text::jsonb
          where organization_id=${org}`;
        reply.mockResolvedValueOnce({
          ok: true, data: { reply: "Vou consultar a agenda.", action: "booking", summary: "Disponibilidade", detail: "" },
        });
        await dispatch("auto", "sent", "Quais horários disponíveis?");
        const later = await receive("sent", "Na segunda tem horário mais tarde?");
        const monday = addDaysISO(saturday, 2);
        const target = zonedWallClockToUtc(monday, "19:00", zone)!.toISOString();
        expect((await valid(org, later))?.r.result.challenge.slots).toEqual([
          zonedWallClockToUtc(monday, "18:15", zone)!.toISOString(), target,
        ]);
        let choice = "Marca na segunda às 19";
        if (scenario !== "pedido informal para marcar na segunda às 19") {
          const single = await receive("sent", "Segunda às 19?");
          expect((await valid(org, single))?.r.result.challenge.slots).toEqual([target]);
          choice = "Pode ser esse horário msm";
          if (scenario === "citação de outra oferta exige escolha explícita") {
            await receive("sent", choice, "outra-oferta");
            expect(sent.mock.calls.at(-1)?.[0].text).toContain("último horário sugerido");
            choice = "segunda às 19";
          } else {
            google.busy.mockClear();
            await receive("sent", "Pode ser esse horário msm?");
            expect(sent.mock.calls.at(-1)?.[0].text).toContain("Quer confirmar?");
            expect(google.busy).not.toHaveBeenCalled();
          }
        }
        expect(book).not.toHaveBeenCalled();
        book.mockImplementationOnce(service.createSessionBooking);
        await receive("sent", choice);
        expect(sent.mock.calls.at(-1)?.[0].text).toContain("Reunião confirmada");
        expect(reply).toHaveBeenCalledOnce();
        expect(google.create).toHaveBeenCalledOnce();
        expect((await bookings()).map(row => Number(row.epoch_ms))).toEqual([Date.parse(target)]);
        return;
      }
      if (scenario === "escolha ambígua mantém a numeração e o prazo" ||
          scenario === "esclarecimento não renova a oferta vencida") {
        const waId = crypto.randomUUID();
        const sendList = async ({ text }: { text: string }) => {
          const messageId = crypto.randomUUID();
          await pg`insert into message(id,organization_id,conversation_id,direction,text,ai_generated,wa_message_id)
            values(${messageId},${org},${id},'out',${text},true,${waId})`;
          return { messageId };
        };
        sent.mockResolvedValueOnce(undefined).mockImplementationOnce(sendList);
        const { current, service, bookings } = await askForAlternatives("à tarde");
        google.busy.mockClear();
        const question = await receive("sent", "Pode ser esse horário msm");
        const kept = (await valid(org, question))?.r.result.challenge;
        expect(kept.slots).toEqual(current);
        expect(kept.choiceUntil).toBeGreaterThan(Date.now());
        expect(sent.mock.calls.at(-1)?.[0].text).toContain("número da opção");
        expect(reply).toHaveBeenCalledOnce();
        expect(google.busy).not.toHaveBeenCalled();
        expect(book).not.toHaveBeenCalled();
        if (scenario === "esclarecimento não renova a oferta vencida") {
          await pg`update agent_turn set result=jsonb_set(result,'{challenge,choiceUntil}','1'::jsonb)
            where organization_id=${org} and id=${question}`;
          await receive("sent", "2");
          expect(sent.mock.calls.at(-1)?.[0].text).toContain("oferta anterior venceu");
          expect(book).not.toHaveBeenCalled();
          expect(await bookings()).toHaveLength(0);
        } else {
          const quoted = await receive("sent", "1", "outra-lista");
          const after = (await valid(org, quoted))?.r.result.challenge;
          expect(after.slots).toEqual(current);
          expect(after.choiceUntil).toBe(kept.choiceUntil);
          expect(book).not.toHaveBeenCalled();
          expect(google.busy).not.toHaveBeenCalled();
          book.mockImplementationOnce(service.createSessionBooking);
          await receive("sent", "2", waId);
          expect(book).toHaveBeenCalledOnce();
          expect((await bookings()).map(row => Number(row.epoch_ms))).toEqual([Date.parse(current[1]!)]);
        }
        return;
      }
      if (scenario === "outras opções no sábado à tarde e confirmação pelo número da nova lista") {
        const { zone, current, answer, service, bookings } = await askForAlternatives("à tarde");
        expect(current).toHaveLength(3);
        current.forEach((slot, i) => expect(answer).toContain((i + 1) + ". " + labelInTz(slot, zone)));
        book.mockImplementationOnce(service.createSessionBooking);
        await receive("sent", "2");
        expect(sent.mock.calls[2]?.[0].text).toContain("Reunião confirmada");
        expect(sent.mock.calls[2]?.[0].text).toContain(labelInTz(current[1]!, zone));
        expect(book).toHaveBeenCalledOnce();
        expect(google.create).toHaveBeenCalledOnce();
        expect((await bookings()).map(row => Number(row.epoch_ms))).toEqual([Date.parse(current[1]!)]);
        return;
      }
      if (scenario === "esgotamento dos horários de sábado de manhã sem confirmar um número antigo") {
        const { current, answer, bookings } = await askForAlternatives("de manhã");
        expect(current).toEqual([]);
        expect(answer).toMatch(/horário|opç|período|vaga/i);
        expect(answer).not.toMatch(/^\d+\. /m);
        await receive("sent", "1");
        expect(book).not.toHaveBeenCalled();
        expect(google.create).not.toHaveBeenCalled();
        expect(await bookings()).toHaveLength(0);
        return;
      }
      if (scenario === "oferta vencida, vaga ocupada e mudança de assunto para preço") {
        const { zone, startUtc, target, service, bookings } = await setupBookingDialog();
        team.agents[0]!.permissions.push("catalog");
        await pg`insert into settings_module (organization_id, module) values (${org}, 'proposals') on conflict do nothing`;
        await pg`insert into proposal_product (id, organization_id, name, unit_cents)
          values (gen_random_uuid(), ${org}, 'Plano Aurora', 30000)`;
        reply.mockResolvedValueOnce({
          ok: true, data: { reply: "Vou consultar a agenda.", action: "booking", summary: "Disponibilidade", detail: "" },
        });
        const first = await dispatch("auto", "sent", "Quais horários disponíveis?");
        expect((await getOffers(org, id))[0]?.startUtc).toBe(target);
        await pg`update agent_turn set sent_at=now()-interval '16 minutes' where organization_id=${org} and id=${first}`;
        google.busy.mockClear();
        await receive("sent", "1");
        expect(google.busy).toHaveBeenCalled();
        expect(sent.mock.calls[1]?.[0].text).toContain("oferta anterior venceu");
        expect(sent.mock.calls[1]?.[0].text).toContain(labelInTz(target, zone));
        expect(book).not.toHaveBeenCalled();

        // A vaga some do Google entre a nova oferta e a tentativa de reserva pelo CRM.
        const next = new Date(Date.parse(target) + 45 * 60_000).toISOString();
        google.busy.mockResolvedValue([{ startUtc, endUtc: next }]);
        book.mockImplementationOnce(service.createSessionBooking);
        const updated = await receive("sent", "1");
        await expect(book.mock.results[0]?.value).rejects.toMatchObject({ code: "slot_taken" });
        const answer = sent.mock.calls[2]?.[0].text;
        expect(answer).toContain("disponibilidade mudou");
        expect(answer).not.toContain(labelInTz(target, zone));
        expect(answer).toContain(labelInTz(next, zone));
        const slots: string[] = (await valid(org, updated))?.r.result.challenge.slots;
        expect(slots[0]).toBe(next);
        expect((await getOffers(org, id)).map(slot => slot.startUtc)).toEqual(slots);

        const price = "Plano Aurora custa R$ 300,00.";
        reply.mockResolvedValueOnce({ ok: true, data: { reply: price, action: "none", summary: "", detail: "" } });
        google.busy.mockClear();
        await receive("sent", "Qual o valor?");
        expect(JSON.stringify(reply.mock.calls.at(-1))).toContain("Qual o valor?");
        expect(sent.mock.calls[3]?.[0].text).toBe(price);
        expect(google.busy).not.toHaveBeenCalled();
        expect(sent).toHaveBeenCalledTimes(4);
        expect(book).toHaveBeenCalledOnce();
        expect(google.create).not.toHaveBeenCalled();
        expect(await bookings()).toHaveLength(0);
        return;
      }
      if (scenario === "consulta de dias úteis e escolha por extenso de um sábado oferecido antes") {
        const { zone, target, service, bookings } = await setupBookingDialog();
        await book.withImplementation(service.createSessionBooking, async () => {
          await reply.withImplementation(async () => ({
            ok: true, data: { reply: "Vou consultar a agenda.", action: "booking", summary: "Disponibilidade", detail: "" },
          }), async () => {
            await dispatch("auto", "sent", "Quais horários disponíveis?");
            expect(google.busy).toHaveBeenCalled();
            expect(sent.mock.calls[0]?.[0].text).toContain(labelInTz(target, zone));
            const turn = await receive("sent", "Durante a semana não tem horário?");
            const [row] = await pg`select result from agent_turn where organization_id=${org} and id=${turn}`;
            const slots: string[] = row?.result?.challenge?.slots ?? [];
            expect(slots.length).toBeGreaterThan(0);
            const answer = sent.mock.calls[1]?.[0].text;
            expect(answer).not.toMatch(/\b(?:sáb|dom)\b/i);
            for (const slot of slots) {
              expect(["mon", "tue", "wed", "thu", "fri"]).toContain(weekdayKeyOf(dayIsoInTz(new Date(slot), zone), zone));
              expect(answer).toContain(labelInTz(slot, zone));
            }
            expect(await bookings()).toHaveLength(0);
            expect(google.create).not.toHaveBeenCalled();
            // receive executa o mesmo despacho em paralelo para verificar a idempotência.
            await receive("sent", "Pode ser sábado às 10");
            expect(sent).toHaveBeenCalledTimes(3);
            expect(sent.mock.calls[2]?.[0].text).toContain("Reunião confirmada");
            expect(sent.mock.calls[2]?.[0].text).toContain(labelInTz(target, zone));
            expect(sent.mock.calls[2]?.[0].meetingButtons.text).not.toContain("https://");
            expect(sent.mock.calls[2]?.[0].meetingButtons.buttons[0]).toMatchObject({text:"Entrar na reunião",id:"https://meet.example.invalid/test"});
            expect(sent.mock.calls[2]?.[0].text).not.toContain("Também enviamos");
            expect(book).toHaveBeenCalledOnce();
            expect(google.create).toHaveBeenCalledOnce();
            expect((await bookings()).map(row => Number(row.epoch_ms))).toEqual([Date.parse(target)]);
          });
        });
        return;
      }
      if (scenario === "convite pelo endereço informado após reserva") {
        const {service}=await setupBookingDialog();
        await pg`insert into smtp_settings(organization_id,enabled,host,port,security,username,from_email)
          values(${org},true,'smtp.example.invalid',587,'starttls','','empresa@example.com')`;
        await pg`update calendar_settings set meeting_notices='{"askEmail":true}' where organization_id=${org}`;
        reply.mockResolvedValueOnce({
          ok:true,data:{reply:"Conferindo a agenda",action:"booking",summary:"Disponibilidade",detail:""},
        });
        await dispatch("auto","sent","Quais horários disponíveis?");
        book.mockImplementationOnce(service.createSessionBooking);
        await receive("sent","1");
        expect(sent.mock.calls[1]?.[0].text).toContain("responda apenas com seu e-mail");
        expect(invite).not.toHaveBeenCalled();
        await receive("sent","ana@example.com");
        expect(invite).toHaveBeenCalledOnce();
        expect(invite.mock.calls[0]?.[0]).toMatchObject({org,to:"ana@example.com"});
        expect(sent.mock.calls[2]?.[0].text).toContain("a***@example.com");
        expect(sent.mock.calls[2]?.[0].text).not.toContain("ana@example.com");
        return;
      }
      if (scenario === "reserva com envio após avançar para fora da etapa do agente") {
        const { service }=await setupBookingDialog();
        const from=crypto.randomUUID(),to=crypto.randomUUID();
        await pg`insert into pipeline_stage(id,organization_id,name,position) values
          (${from},${org},'Entrada',1),(${to},${org},'Agendada',2)`;
        await pg`insert into lead(id,organization_id,contact_id,stage_id) values(${id},${org},${id},${from})`;
        team.rules[0]!.stage=from;
        reply.mockResolvedValueOnce({
          ok:true,data:{reply:"Conferindo a agenda",action:"booking",summary:"Disponibilidade",detail:""},
        });
        await dispatch("auto","sent","Quais horários disponíveis?");
        book.mockImplementationOnce(service.createSessionBooking);
        await receive("sent","1");
        expect((await context(org,id))?.stage).toBe(to);
        expect(sent.mock.calls[1]?.[0].text).toContain("Reunião confirmada");
        expect(await pg`select 1 from meeting_notice where organization_id=${org} and channel='chat' and status='sent'`).toHaveLength(1);
        return;
      }
      if (scenario === "reserva direta") {
        await pg`insert into member(id,organization_id,user_id,role) values(${user},${org},${user},'owner')`;
        const hours = Object.fromEntries(["mon","tue","wed","thu","fri","sat","sun"].map(d => [d,[{start:"09:00",end:"18:00"}]]));
        await pg`insert into calendar_settings(id,organization_id,weekly_hours,timezone,min_notice_hours)
          values(${id},${org},${JSON.stringify(hours)}::text::jsonb,'America/Sao_Paulo',24)`;
        const day = addDaysISO(todayInTz(new Date(), "America/Sao_Paulo"), 3).split("-").reverse().join("/");
        team.agents[0]!.permissions.push("booking");
        team.agents[0]!.policy = { automatic: ["booking"], bookingNotice: 48 };
        book.mockResolvedValueOnce({ label: day, meetingLink: "https://meet.example.invalid/test" });
        const turn = await dispatch("auto", "sent", "Agende uma reunião para " + day + " às 14h");
        expect(book).toHaveBeenCalledTimes(1);
        expect(sent).toHaveBeenCalledTimes(1);
        expect((await valid(org, turn))?.r.result.sentReply).toContain("Reunião confirmada");
        return;
      }
      if (scenario === "menção em agendamento") {
        team.links.push({ id: "h", source: "a", target: "human", stage: "", mode: "review", keywords: "atendente humano" });
        await dispatch("auto", "sent", "Quero agendar uma reunião com um atendente humano");
        expect(sent).toHaveBeenCalledTimes(1);
        expect((await pg`select ai_enabled from conversation where id=${id}`)[0]?.ai_enabled).toBe(true);
        await dispatch("auto", "human", "Quero um atendente humano agora");
        expect(sent).toHaveBeenCalledTimes(1);
        expect((await pg`select ai_enabled from conversation where id=${id}`)[0]?.ai_enabled).toBe(false);
        return;
      }
      if (scenario === "erro do provedor") {
        reply.mockResolvedValueOnce({ok:false, failure:{kind:"http",status:400}} as unknown as Awaited<ReturnType<typeof reply>>);
        const failed = await dispatch("auto", "failed");
        const [row] = await pg`select ai_enabled,handoff_reason,handoff_at from conversation where id=${id}`;
        expect(row).toMatchObject({ai_enabled:true,handoff_reason:null,handoff_at:null});
        expect((await pg`select reason from agent_turn where id=${failed}`)[0]?.reason).toContain("HTTP 400");
        expect(sent).not.toHaveBeenCalled();
        const recovered = await dispatch("auto", "sent");
        expect((await valid(org, recovered))?.r.result.sentReply).toBe("Olá!");
        expect(sent).toHaveBeenCalledTimes(1);
        return;
      }
      if (scenario.startsWith("avanço ")) {
        const next = crypto.randomUUID();
        const direct = scenario === "avanço direto";
        const sequence = !direct && scenario !== "avanço automático";
        const manual = scenario === "avanço em funil manual";
        const promise = scenario === "avanço recusado com promessa";
        const superseded = scenario === "avanço recusado seguido de nova mensagem";
        const missing = scenario === "avanço sem o campo Nicho" || promise || superseded;
        const review = scenario === "avanço sob revisão";
        const fields = missing ? ["Nicho"] : ["interesse"];
        const incoming = "Depende da demanda, podemos responder em 15 min ou em uma hora.";
        const answer = promise
          ? "Movi sua negociação para a próxima etapa."
          : "Entendi. Um CRM com IA pode responder a quem pede orçamento e acompanhar o retorno. Topa um bate-papo de 30 min para conhecer a solução?";
        const interest = "CRM com IA para atender quem pediu orçamento";
        await pg`insert into member(id,organization_id,user_id,role) values(${user},${org},${user},'owner')`;
        await pg`insert into sales_funnel(organization_id,id,name,is_default,ai_mode,ai_rules)
          values(${org},'principal','Principal',true,${manual ? "manual" : "automatic"},${JSON.stringify([{stageId:next,fields}])}::text::jsonb)
          on conflict (organization_id,id) do update set ai_mode=excluded.ai_mode,ai_rules=excluded.ai_rules`;
        await pg`insert into pipeline_stage(id,organization_id,name,position) values
          (${id},${org},'Novo',0),(${next},${org},'Entendendo a necessidade',1)`;
        await pg`insert into lead(id,organization_id,contact_id,stage_id,position) values(${id},${org},${id},${id},1)`;
        if (!sequence) {
          await pg`update contact set ficha=${JSON.stringify({ interesse: interest })}::text::jsonb
            where organization_id=${org} and id=${id}`;
        }
        team.agents[0]!.permissions.push("stage", "ficha", "qualify");
        team.agents[0]!.policy = { sequence, automatic: ["qualify", "stage"], destinations: [next] };
        const stage = { action: "stage", detail: next } as const;
        const qualify = { action: "qualify", detail: interest } as const;
        if (direct) {
          team.rules[0]!.graph = {
            entry: "move",
            nodes: [{ id: "move", type: "target", agent: "a", direct: { ...stage, reply: answer } }],
          };
        } else {
          const action = sequence ? { ...qualify, plan: [qualify, stage] } : stage;
          reply.mockResolvedValueOnce({ ok: true, data: { ...action, reply: answer, summary: interest } });
        }

        const newer = crypto.randomUUID();
        if (superseded) {
          const actual = await vi.importActual<typeof import("@/server/bot/stage")>("@/server/bot/stage");
          vi.mocked(moverEtapaPorElCerebro).mockImplementationOnce(async (input) => {
            const result = await actual.moverEtapaPorElCerebro(input);
            // A etapa já foi recusada quando outra mensagem chega, antes da decisão de enviar.
            if (!result.ok && result.code === "funnel_criteria") {
              await pg`insert into message(id,organization_id,conversation_id,direction,text)
                values(${newer},${org},${id},'in','Prefiro continuar por aqui.')`;
            }
            return result;
          });
        }
        // O mesmo evento chega a dois workers. Só um pode executar cada ação e enviar a resposta.
        const expected = superseded ? ["cancelled", "failed"]
          : direct ? "approved" : review ? "pending" : promise ? "failed" : "sent";
        const turn = await dispatch(review ? "copilot" : "auto", expected, incoming);
        if (superseded) expect((await context(org, id))?.latest).toBe(newer);
        const [row] = await pg`select reason,result,sent_at from agent_turn where organization_id=${org} and id=${turn}`;
        expect(reply).toHaveBeenCalledTimes(direct ? 0 : 1);
        expect(moverEtapaPorElCerebro).toHaveBeenCalledTimes(review ? 0 : 1);
        expect(upsertFicha).toHaveBeenCalledTimes(sequence && !review ? 1 : 0);
        const [contact] = await pg`select ficha from contact where organization_id=${org} and id=${id}`;
        if (review) expect(contact?.ficha?.interesse).toBeUndefined();
        else expect(contact?.ficha).toEqual({ interesse: interest });
        const moved = !manual && !missing && !review;
        const [lead] = await pg`select stage_id from lead where organization_id=${org} and id=${id}`;
        expect(lead?.stage_id).toBe(moved ? next : id);
        const moves = await pg`select from_stage_id,to_stage_id,agent_snapshot from lead_stage_event where organization_id=${org}`;
        expect(moves).toHaveLength(moved ? 1 : 0);
        if (moved) {
          expect(moves[0]).toMatchObject({from_stage_id:id,to_stage_id:next,agent_snapshot:{name:"Lia",id:"a"}});
          expect(row?.result.executed).toBe(true);
        } else if (!review) {
          expect(row?.result.executed).not.toBe(true);
          if (manual) expect(row?.reason).toMatch(/manual|equipe/i);
          else if (!superseded) {
            expect(row?.result.actionIssue?.code).toBe("funnel_criteria");
            expect(row?.reason).toContain("Nicho");
          }
        }
        if (sequence && !review) expect(row?.result.completed).toBe(moved ? 2 : 1);
        if (scenario === "avanço sem o campo Nicho") {
          const report = await (await teamReport(new Request("http://localhost/api/agent/team"))).json();
          expect(report.metrics.find((m: { agent: string }) => m.agent === "a"))
            .toMatchObject({ qualified: 1, sent: 1 });
          expect(row?.result.summary).toBeNull();
        }
        if (expected === "sent") {
          expect(sent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            organizationId: org, conversationId: id, aiGenerated: true, text: answer,
          }));
          expect(row?.result.sentReply).toBe(answer);
          expect(row?.sent_at).toBeTruthy();
        } else {
          expect(sent).not.toHaveBeenCalled();
          expect(row?.result.sentReply).toBeUndefined();
          expect(row?.sent_at).toBeNull();
        }
        return;
      }
      await dispatch("human", "manual");
      expect(reply).not.toHaveBeenCalled();
      const observed = await dispatch("observe", "observed");
      expect(sent).not.toHaveBeenCalled();
      const pending = await dispatch("copilot", "pending");
      expect(sent).not.toHaveBeenCalled();
      expect(await valid(org, pending)).not.toBeNull();
      const tested = await dispatch("auto", "sent");
      await pg`insert into member(id,organization_id,user_id,role) values(${user},${org},${user},'owner')`;
      expect((await valid(org, tested))?.r.result.sentReply).toBe("Olá!");
      await pg`insert into agent_incident(organization_id,turn_id,conversation_id,agent,channel,risk,state,automatic,paused,content)
        values(${org},${tested},${id},'a',${c!.channel},'alto','sent',true,true,'{}')`;
      expect((await context(org, id))?.live).toBe(false);
      expect(await valid(org, tested)).toBeNull();
      await Promise.all([
        alertIncident(org, tested),
        alertIncident(org, tested),
      ]);
      const notices = await incidentNotices(session);
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatchObject({
        kind: "incident",
        id: tested,
        href: "/inbox?conversation=" + id,
      });
      const outsider = {
        ...session,
        role: "member",
        access: {
          memberId: crypto.randomUUID(),
          confidential: true,
          policy: null,
        },
      };
      await pg`update conversation set crm_confidential=true where organization_id=${org} and id=${id}`;
      expect(await incidentNotices(outsider)).toEqual([]);
      await dismissIncident(outsider, tested);
      expect(await incidentNotices(session)).toHaveLength(1);
      await pg`update conversation set crm_confidential=false where organization_id=${org} and id=${id}`;
      await dismissIncident(session, tested);
      await alertIncident(org, tested);
      expect(await incidentNotices(session)).toEqual([]);
      expect((await context(org, id))?.live).toBe(false);
      await pg`update agent_incident set resolved_at=now(), reviewer=${user}, paused=false where organization_id=${org} and turn_id=${tested}`;
      expect((await context(org, id))?.live).toBe(true);
      await pg`delete from agent_incident where organization_id=${org} and turn_id=${tested}`;
      const req = (payload: unknown) =>
        new Request("http://localhost/api/agent/team", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      const input = { revision: n, config: team };
      const proof = await teamPost(req({ ...input, op: "critical" }));
      expect((await proof.json()).token).toBeTruthy();
      expect(
        (await teamPost(req({ ...input, op: "save", certificates: {} })))
          .status,
      ).toBe(422);
      const log = {
        revision: n,
        draft: false,
        profiles: ["a", "b"].map((id) => ({ id, name: id, model: "test" })),
        suite: {
          minimum: 70,
          cases: [{ text: "Mensagem fictícia", expected: "any" }],
        },
        list: [{ reason: "A" }, { reason: "B" }],
      };
      const { id: runId } = await (await comparisons.POST(req(log))).json();
      expect(
        (await (await comparisons.GET(req({}))).json()).items[0].suite,
      ).toEqual(log.suite);
      expect((await comparisons.DELETE(req({ id: runId }))).ok).toBe(true);
      expect(await collectLearning(org, tested, user, "Dúvida")).toBe(true);
      expect(await collectLearning(org, tested, user, "Repetida")).toBe(false);
      expect((await listLearning(org, "pending", "", 0))[0]?.question).toBe(
        "Olá",
      );
      const candidate = team.agents[0]!;
      const sample = {reply:"Olá",summary:"",action:"none",detail:""};
      const evaluate = async(afterScore:number) => {
        reply.mockResolvedValueOnce({ok:true,data:sample})
             .mockResolvedValueOnce({ok:true,data:sample})
             .mockResolvedValueOnce({ok:true,data:{...sample,...{assessment:"Nota simulada",beforeScore:84,afterScore}}});
        return runLearning(org,tested,candidate,"Orientação",n);
      };
      const regress = await evaluate(82);
      expect(regress?.passed).toBe(false);
      const approve = (run:string, text="Orientação", revision=n) =>
        reviewLearning(org,tested,"QA","approved","Motivo",text,revision,user,{id:run,agent:candidate});
      expect(await approve(regress!.id)).toBe(false);
      expect(await reviewLearning(org,tested,"QA","approved","Motivo","Orientação",n,user,{id:null,agent:candidate,manual:true})).toBe(false);
      const accepted = await evaluate(92);
      expect(accepted?.passed).toBe(true);
      expect(await approve(accepted!.id,"Outra orientação")).toBe(false);
      expect(await approve(accepted!.id,"Orientação",n+1)).toBe(false);
      expect(await learningStats(org,"a")).toMatchObject({pending:1,tested:1,passed:1});
      expect((await listLearning(org,"pending","a",0))[0]?.run.id).toBe(accepted?.id);
      expect(await approve(accepted!.id)).toBe(true);
      expect(await approve(accepted!.id)).toBe(false);
      expect(
        await reviewLearning(
          org,
          tested,
          "QA",
          "reverted",
          "Motivo",
          "",
          n,
          user,
        ),
      ).toBe(true);
      expect(
        (await listLearning(org, "reverted", "a", 0))[0]?.trail,
      ).toHaveLength(2);
      const auditData = {
        risk: "alto",
        finding: "Promessa sem fonte",
        category: "Promessa indevida",
        evidence: "Revisar",
        recommendation: "Consultar a tabela de preços",
      };
      const mockAudit = () =>
        reply.mockResolvedValueOnce({
          ok: true,
          data: {
            ...auditData,
            reply: "",
            summary: "",
            action: "none",
            detail: "",
          },
        });
      mockAudit();
      const before = reply.mock.calls.length;
      await Promise.all([
        auditTurn(org, tested, false),
        auditTurn(org, tested, true),
      ]);
      expect(reply.mock.calls.length).toBe(before + 1);
      expect(JSON.stringify(reply.mock.calls.at(-1))).toContain("enviada");
      mockAudit();
      await auditTurn(org, observed, false);
      const readReport = async (q: string) =>
        (
          await supervisor.GET(
            new Request("http://localhost/api/agent/supervisor?" + q),
          )
        ).json();
      expect((await readReport("period=week")).stats).toMatchObject({
        audited: 2,
        high: 2,
        repeats: 1,
        resolved: 0,
      });
      expect((await readReport("channel=other")).stats.total).toBe(0);
      const learning = req({ op: "learn", id: observed });
      expect((await supervisor.POST(learning.clone())).ok).toBe(true);
      expect((await supervisor.POST(learning)).status).toBe(409);
      expect((await listLearning(org, "pending", "a", 0))[0]?.correction).toBe(
        auditData.recommendation,
      );
      expect(
        (
          await supervisor.POST(
            req({ op: "resolve", id: tested, reason: "Revisado" }),
          )
        ).ok,
      ).toBe(true);
      const day = await readReport("period=day");
      expect(day.stats.resolved).toBe(1);
      expect(
        day.rows.find((r: { id: string }) => r.id === tested).resolution,
      ).toBe("Revisado");
      session.role = "member";
      expect((await supervisor.GET(req({}))).status).toBe(403);
      session.role = "owner";
      expect(sent).toHaveBeenCalledOnce();
      expect(await valid(org, pending)).toBeNull();
      const report = await (
        await teamReport(new Request("http://localhost/api/agent/team"))
      ).json();
      expect(report.revision).toBe(4);
      expect(report.turns).toHaveLength(4);
      expect(
        report.metrics.find((m: { agent: string }) => m.agent === "a"),
      ).toMatchObject({ sent: 1, pending: 0, responses: 3 });
      expect(
        report.turns.find((t: { state: string }) => t.state === "observed")
          .reply,
      ).toBe("Olá!");
      expect((await published("other-org")).revision).toBe(0);
      reply.mockImplementationOnce(async () => {
        await pg`update conversation set ai_enabled=false where organization_id=${org} and id=${id}`;
        return {
          ok: true,
          data: { reply: "Teste", summary: "", action: "none", detail: "" },
        };
      });
      await dispatch("auto", "cancelled");
      expect(sent).toHaveBeenCalledOnce();
      await pg`update conversation set ai_enabled=true where organization_id=${org} and id=${id}`;
      team.agents.push({ ...team.agents[0]!, id: "b", name: "Nina" });
      team.rules.push({
        ...team.rules[0]!,
        id: "regra2",
        agent: "b",
        priority: 2,
      });
      team.links.push({
        id: "transfer",
        source: "a",
        target: "b",
        keywords: "olá",
        mode: "review",
        stage: "",
      });
      const transfer = await dispatch("auto", "pending");
      expect((await valid(org, transfer))?.a?.name).toBe("Nina");
      expect(sent).toHaveBeenCalledOnce();
      const challenge: Challenge = {
        action: "billing",
        token: "test",
        code: "123ABC",
      };
      expect(acceptance(challenge, "sim")).toBeNull();
      expect(acceptance(challenge, "CONFIRMO 123ABC agora")).toBeNull();
      expect(
        acceptance(
          { action: "booking", code: "123ABC", slots: ["utc"] },
          "AGENDAR 123ABC 1",
        ),
      ).toBe("utc");
      await pg`update agent_turn set state='sent',result=${JSON.stringify({ challenge })}::text::jsonb,sent_at=now()-interval '20 minutes' where organization_id=${org} and id=${transfer}`;
      const mid = crypto.randomUUID();
      await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${mid},${org},${id},'in','CONFIRMO 123ABC')`;
      const accept = () =>
        confirm(session, id, mid, transfer, challenge, "CONFIRMO 123ABC");
      await expect(accept()).rejects.toThrow("expired");
      await pg`update agent_turn set sent_at=(select created_at from message where organization_id=${org} and id=${mid})-interval '1 microsecond' where organization_id=${org} and id=${transfer}`;
      await expect(confirm(session,id,mid,transfer,{...challenge,token:"alterado"},"CONFIRMO 123ABC")).rejects.toThrow("expired");
      await accept();
      await expect(accept()).rejects.toThrow("expired");
      expect(billing).toHaveBeenCalledOnce();
      const meeting:Challenge={action:"booking",code:"ACE123",slots:["2027-01-12T12:00:00Z"]};
      await pg`insert into settings_module(organization_id,module) values(${org},'calendar') on conflict do nothing`;
      const msg=crypto.randomUUID();
      await pg`update agent_turn set result=${JSON.stringify({challenge:meeting})}::text::jsonb,sent_at=clock_timestamp() where organization_id=${org} and id=${transfer}`;
      await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${msg},${org},${id},'in','AGENDAR ACE123 1')`;
      const schedule=(input:Challenge)=>confirm(session,id,msg,transfer,input,"AGENDAR ACE123 1");
      await expect(schedule({...meeting,slots:["2027-01-12T14:00:00Z"]})).rejects.toThrow("expired");
      await Promise.allSettled([schedule(meeting),schedule(meeting)]);
      expect(book).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({organizationId:org,conversationId:id,startUtc:meeting.slots![0],requireOffer:true}));
      const original = structuredClone(team);
      team.links = [];
      team.agents[0]!.permissions.push("followup");
      team.rules[0]!.graph = {
        entry: "test",
        nodes: [
          {
            type: "condition",
            id: "test",
            field: "keywords",
            value: "olá",
            yes: "a",
            no: "city",
          },
          {
            type: "condition",
            id: "city",
            field: "city",
            value: "Porto Alegre",
            yes: "a",
            no: "h",
          },
          {
            type: "target",
            id: "a",
            agent: "a",
            waitMinutes: 10,
            followup: "Revisar proposta",
          },
          { type: "target", id: "h", agent: "human" },
        ],
      };
      const waiting = await dispatch("auto", "sent");
      const url = "http://localhost/api/agent/waits";
      const read = async (state: string) =>
        (await waitList(new Request(url + "?state=" + state))).json();
      const finish = async () =>
        changeWait(
          new Request(url, {
            method: "POST",
            body: JSON.stringify({ state: "done", id: waiting }),
          }),
        );
      expect((await read("waiting")).rows[0]).toMatchObject({
        id: waiting,
        followup: "Revisar proposta",
        steps: ["Mensagem contém · olá → Sim", "Lia"],
      });
      expect((await finish()).status).toBe(409);
      await pg`update agent_wait set due_at=now()-interval '1 minute' where organization_id=${org} and turn_id=${waiting}`;
      await refreshWait(org, waiting);
      expect((await read("review")).rows).toHaveLength(1);
      const status = (await Promise.all([finish(), finish()]))
        .map((r) => r.status)
        .sort();
      expect(status).toEqual([200, 409]);
      expect((await read("done")).rows[0]).toMatchObject({ actor: "QA" });
      const cancelled = await dispatch("auto", "sent");
      const cancel = () =>
        changeWait(
          new Request(url, {
            method: "POST",
            body: JSON.stringify({ state: "cancelled", id: cancelled }),
          }),
        );
      expect((await cancel()).status).toBe(200);
      expect((await cancel()).status).toBe(409);
      expect((await read("cancelled")).rows[0]).toMatchObject({
        id: cancelled,
        actor: "QA",
      });
      const revisit = (body: object) =>
        reviewFlow(
          new Request("http://localhost/api/agent/flow-review", {
            method: "POST",
            body: JSON.stringify(body),
          }),
        );
      const calls = sent.mock.calls.length;
      const modelCalls = reply.mock.calls.length;
      const playback = { op: "preview", id: waiting, index: 1 };
      session.role = "member";
      expect((await revisit(playback)).status).toBe(403);
      session.role = "owner";
      session.organizationId = crypto.randomUUID();
      expect((await revisit(playback)).status).toBe(403);
      session.organizationId = org;
      expect((await revisit({ ...playback, index: 2 })).status).toBe(409);
      expect(await (await revisit(playback)).json()).toMatchObject({
        steps: ["Lia"],
        changed: false,
        trace: [{ ms: expect.any(Number) }],
      });
      expect(reply).toHaveBeenCalledTimes(modelCalls);
      expect(sent).toHaveBeenCalledTimes(calls);
      expect((await read("done")).rows[0].trace).toHaveLength(2);

      team.agents[0]!.policy = { sequence: true };
      team.agents[0]!.permissions.push("qualify", "task");
      const first = { action: "qualify", detail: "Teste" };
      const plan = {
        ...first,
        plan: [first, { action: "task", detail: "Revisar" }],
      };
      async function fail(phase: "applying" | "sending", started = false) {
        const turn = await dispatch("copilot", "pending");
        await pg`update agent_turn set state=${phase},result=result||${JSON.stringify(started ? { ...plan, started: 1 } : plan)}::text::jsonb where organization_id=${org} and id=${turn}`;
        await failureReason(org, turn);
        return () => revisit({ op: "review", id: turn });
      }
      expect((await (await fail("sending"))()).status).toBe(409);
      expect((await (await fail("applying", true))()).status).toBe(409);
      const restore = await fail("applying");
      expect(
        (await Promise.all([restore(), restore()])).map((r) => r.status).sort(),
      ).toEqual([200, 409]);
      const [recovered] =
        await pg`select state,result->>'reviewedBy' actor from agent_turn where organization_id=${org} and result?'reviewedAt'`;
      expect(recovered).toMatchObject({ state: "pending", actor: user });
      expect(sent).toHaveBeenCalledTimes(calls);

      // O perfil já foi consultado pelo ramo de cidade. Repetir a gravação
      // agora também exercita o cliente SQL depois de inicializar o Drizzle.
      const beforeDirect = reply.mock.calls.length;
      const graph = team.rules[0]!.graph!;
      const target = graph.nodes.findIndex((node) => node.id === "a");
      graph.nodes[target] = {
        id: "a",
        type: "target",
        agent: "a",
        direct: {
          action: "task",
          detail: "Preparar orçamento",
          reply: "Vamos avaliar.",
        },
      };
      const fixed = await dispatch("copilot", "pending");
      const [task] =
        await pg`select result from agent_turn where id=${fixed} and organization_id=${org}`;
      expect(task?.result).toMatchObject({
        action: "task",
        detail: "Preparar orçamento",
        reply: "Vamos avaliar.",
      });
      expect((await valid(org,fixed))?.a).toBeTruthy();
      const stale=encryptSecret(JSON.stringify({docs:[{id:"removed",version:1}]}));
      await pg`update agent_turn set audit_sources=${JSON.stringify(stale)}::text::jsonb where organization_id=${org} and id=${fixed}`;
      expect(await valid(org,fixed)).toBeNull();
      team.agents[0]!.permissions.push("attachPdf");
      const document = { id: "b".repeat(64), name: "Proposta.pdf" };
      graph.nodes[target] = {
        id: "a",
        type: "target",
        agent: "a",
        document,
        direct: { action: "none", detail: "", reply: "Segue a proposta." },
      };
      const pdf = await dispatch("auto", "pending");
      expect((await valid(org, pdf))?.r.result.graphRun.document).toEqual(
        document,
      );
      expect(reply).toHaveBeenCalledTimes(beforeDirect);
      expect(sent).toHaveBeenCalledTimes(calls);

      Object.assign(team, original);
      expect((await published(org, 4)).config.rules[0]?.graph).toBeUndefined();
      team.links[0] = { ...team.links[0]!, target: "human", members: [user] };
      await dispatch("auto", "human");
      const [assigned] =
        await pg`select assignee_id,ai_enabled from conversation where organization_id=${org} and id=${id}`;
      expect(assigned).toMatchObject({ assignee_id: user, ai_enabled: false });
      await pg`update uazapi_credentials set sync_policy='{"mode":"selective","ai":false}' where organization_id=${org}`;
      expect(await valid(org, transfer)).toBeNull();
    } finally {
      google.busy.mockReset();
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id=${user}`;
      delete db.__wordpanecrmSql;

    }
  },
);
