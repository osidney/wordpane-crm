import { describe, it, expect, vi } from "vitest";
import { agentCalendar, chooseSlot, requestedMeeting, requestedSlot, shareLimits, withinWindow } from "@/server/agenda/agent-booking";
import { googleBusy } from "@/server/agenda/google-busy";
import { DEFAULT_CALENDAR_SETTINGS } from "@/server/agenda/settings";
import { filterFreeSlots } from "@/server/agenda/availability";

const zone = "America/Sao_Paulo";
const slots = ["2026-12-21T13:00:00Z", "2026-12-21T18:00:00Z", "2026-12-22T18:00:00Z"];
describe("Agenda por agente", () => {
  it("aplica 48 horas corridas e revalida a janela ao confirmar pelo link", () => {
    const now = new Date("2026-12-19T13:00:00Z");
    const settings = agentCalendar({ ...DEFAULT_CALENDAR_SETTINGS, timezone: zone, minNoticeHours:24, maxDaysAhead:7 },
      shareLimits('agent:{"bookingNotice":48,"bookingDays":15}'));
    expect(settings.minNoticeHours).toBe(48);
    expect(settings.maxDaysAhead).toBe(7);
    expect(withinWindow(slots[0]!,settings,now)).toBe(true);
    expect(withinWindow(slots[0]!,settings,new Date(+now+1))).toBe(false);
    expect(withinWindow("2027-01-02T13:00:00Z",settings,now)).toBe(false);
    expect(agentCalendar(settings,{bookingNotice:12}).minNoticeHours).toBe(48);
    expect(shareLimits("")).toEqual({});
  });
  it("interpreta somente escolhas inequívocas", () => {
    for(const reply of ["2","Pode ser o segundo horário","segunda às 15h","21/12 às 15:00","opção 2"])
      expect(chooseSlot(slots,zone,reply)).toBe(slots[1]);
    for(const reply of ["segunda", "às 15h", "sim", "não quero o segundo", "2 ou 3", "5", "14h"])
      expect(chooseSlot(slots,zone,reply)).toBeNull();
  });
  describe("Escolha de horário na conversa", () => {
    // Sexta-feira, 1º de janeiro, às 22h em São Paulo. Em UTC já é sábado.
    const now = new Date("2027-01-02T01:00:00Z");
    const saturday = ["2027-01-02T13:00:00Z", "2027-01-02T13:45:00Z", "2027-01-02T14:30:00Z"];
    const weekdays = ["2027-01-04T13:00:00Z", "2027-01-05T18:00:00Z"];

    it("reconhece comandos informais com dia e hora sem agendar por aproximação", () => {
      const monday = ["2027-01-04T21:15:00Z", "2027-01-04T22:00:00Z"];
      for (const text of [
        "Marca na segunda às 19", "Marca pra mim na segunda às 19h!", "Agenda para segunda-feira às 19:00",
        "Marque segunda às 7 da noite", "Agende 04/01 às 19", "Pode reservar segunda às 19 horas, por favor",
      ]) expect(chooseSlot(monday, zone, text, now), text).toBe(monday[1]);
      for (const text of [
        "Marca na segunda às 19?", "Não marca na segunda às 19", "Marca na segunda às 19 ou 18:15",
        "Marca na segunda às 19 e manda o preço", "Marca na segunda às 19:15", "Agenda para segunda",
      ]) expect(chooseSlot(monday, zone, text, now), text).toBeNull();
      expect(chooseSlot([...monday, "2027-01-11T22:00:00Z"], zone, "Marca na segunda às 19", now)).toBeNull();
    });

    it("só aceita referência afirmativa com uma única opção na mensagem atual", () => {
      const single = [saturday[1]!];
      for (const text of [
        "Pode ser esse horário msm", "Esse mesmo!", "Pode marcar", "Agenda pra mim", "Fechado.",
        "Esse tá ótimo", "Esse horário está perfeito!", "Sim, pode confirmar esse horário", "Pode ser essa opção",
      ]) {
        expect(chooseSlot(single, zone, text, now, weekdays), text).toBe(single[0]);
        expect(chooseSlot([], zone, text, now, single), text).toBeNull();
        expect(chooseSlot(saturday, zone, text, now), text).toBeNull();
        expect(requestedMeeting(text), text).toBeNull();
      }
      for (const text of [
        "Esse mesmo?", "Pode ser esse horário msm?", "Esse não", "Não pode marcar", "Esse ou outro",
        "Sim", "Ok", "Talvez", "Esse mesmo se der", "Pode marcar mais tarde?", "Marca outro horário",
        "Pode confirmar o valor", "Fechado, mas pode ser outro dia?", "Pode ser esse horário ou sexta",
      ]) expect(chooseSlot(single, zone, text, now), text).toBeNull();
    });

    it("aceita dia e hora sem exigir número da opção ou sufixo h", () => {
      expect(chooseSlot(saturday, zone, "Pode ser sábado às 10", now)).toBe(saturday[0]);
      expect(chooseSlot(saturday, zone, "Sábado às 10 da manhã", now)).toBe(saturday[0]);
      expect(chooseSlot(weekdays, zone, "Pode marcar na terça às 3 da tarde", now)).toBe(weekdays[1]);
      expect(chooseSlot(saturday, zone, "sábado às 10 da noite", now)).toBeNull();
      expect(chooseSlot(saturday, zone, "02/01/2027 às 10:45", now)).toBe(saturday[1]);
      expect(chooseSlot(saturday, zone, "Pode ser dia 2 às 10:45", now)).toBe(saturday[1]);
      expect(chooseSlot(saturday, zone, "Pode marcar para dia 02/01 às 10:45", now)).toBe(saturday[1]);
      expect(chooseSlot(saturday, zone, "dia 2 às 10:45?", now)).toBeNull();
      expect(chooseSlot(saturday, zone, "dia 2", now)).toBeNull();
      expect(chooseSlot(saturday, zone, "dia 2 às 10", now, ["2027-02-02T13:00:00Z"])).toBeNull();
      expect(chooseSlot(saturday, zone, "às 11:30", now)).toBe(saturday[2]);
      expect(chooseSlot(saturday, zone, "02/01/2028 às 10:45", now)).toBeNull();
    });

    it("só recupera uma oferta anterior com dia explícito", () => {
      const choose = (text: string) => chooseSlot(weekdays, zone, text, now, saturday);
      expect(choose("Pode ser sábado às 10")).toBe(saturday[0]);
      expect(choose("02/01 às 10:45")).toBe(saturday[1]);
      expect(choose("Dia 2 às 10:45")).toBe(saturday[1]);
      expect(choose("1")).toBe(weekdays[0]);
      expect(choose("o segundo horário")).toBe(weekdays[1]);
      expect(choose("às 10h")).toBe(weekdays[0]);
      expect(choose("10:45")).toBeNull();
      expect(choose("3")).toBeNull();
    });

    it("usa a data local da agenda para hoje e amanhã", () => {
      const options = ["2027-01-02T02:00:00Z", ...saturday];
      expect(chooseSlot(options, zone, "Hoje às 23h", now)).toBe(options[0]);
      expect(chooseSlot(options, zone, "Amanhã às 10h", now)).toBe(saturday[0]);
      expect(chooseSlot(options, zone, "Hoje às 10h", now)).toBeNull();
      expect(requestedSlot(options, zone, "Agende hoje às 23h", now)).toBe(options[0]);
      expect(requestedSlot(options, zone, "Marque amanhã às 10h", now)).toBe(saturday[0]);
    });

    it("não confirma perguntas, recusas, alternativas ou horários indisponíveis", () => {
      for (const text of [
        "Durante a semana não tem horário?", "sábado às 10?", "Pode ser sábado às 10?",
        "Não", "Não quero sábado às 10", "sábado às 10 ou 10:45", "sábado às 10:15",
        "1 ou 2", "Qual o preço?", "Quero falar com um atendente",
      ]) expect(chooseSlot(saturday, zone, text, now), text).toBeNull();
      const twoSaturdays = [...saturday, "2027-01-09T13:00:00Z"];
      expect(chooseSlot(twoSaturdays, zone, "sábado às 10", now)).toBeNull();
    });

    it("só reserva sem oferta quando recebe um comando explícito", () => {
      for (const text of [
        "Pode ser sábado às 10", "Amanhã às 10h", "Agende amanhã às 10h?",
        "Não marque amanhã às 10h", "Marque amanhã às 10h ou 10:45", "2",
      ]) {
        expect(requestedMeeting(text), text).toBeNull();
        expect(requestedSlot(saturday, zone, text, now), text).toBeNull();
      }
      const command = "Agende 02/01/2027 às 10:45";
      expect(requestedMeeting(command)).not.toBeNull();
      expect(requestedSlot(saturday, zone, command, now)).toBe(saturday[1]);
    });
  });
  it("respeita eventos de dia inteiro, transparência, cancelamentos, páginas e o evento em edição",async()=>{
    const load = vi.fn().mockResolvedValueOnce({timeZone:zone,items:[
      {id:"dia",start:{date:"2026-12-21"},end:{date:"2026-12-22"}},
      {id:"livre",transparency:"transparent"}, {id:"cancelado",status:"cancelled"}, {id:"proprio"},
    ],nextPageToken:"next"}).mockResolvedValueOnce({items:[
      {id:"hora",start:{dateTime:"2026-12-22T14:45:00-03:00"},end:{dateTime:"2026-12-22T15:15:00-03:00"}},
    ]});
    const now=new Date("2026-12-18T12:00Z");
    const busy=await googleBusy(load,now,new Date("2026-12-24T00:00Z"),zone,"proprio");
    expect(busy).toHaveLength(2);
    expect(busy[0]?.startUtc).toBe("2026-12-21T03:00:00.000Z");
    expect(load.mock.calls[1]![0].get("pageToken")).toBe("next");
    expect(filterFreeSlots(slots.map(startUtc=>({startUtc,endUtc:new Date(Date.parse(startUtc)+2700000).toISOString()})),busy,
      {now,minNoticeHours:48,timezone:zone})).toEqual([]);
  });
  it("não usa uma resposta incompleta como agenda livre",async()=>{
    await expect(googleBusy(async()=>({items:[{id:"sem-hora"}]}),new Date(),new Date(),zone)).rejects.toThrow();
  });
});
