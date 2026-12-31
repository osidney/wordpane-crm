import { describe, expect, it } from "vitest";
import { labelInTz, timeInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { isBookingFollowup, selectBookingSlots } from "@/server/agenda/booking-preference";
import { acceptance, type Challenge } from "@/server/ai/team-confirm";

const timezone = "America/Sao_Paulo";
const now = new Date("2027-01-02T01:00:00Z"); // dia 1 no fuso da agenda
const options = { timezone, now, limit: 3 };
const available = ["02", "04", "05", "06", "07", "08", "09"].flatMap(day =>
  ["10:00", "10:45", "11:30", "14:00", "15:00", "17:30", "19:00"].map(time => {
    const start = zonedWallClockToUtc("2027-01-" + day, time, timezone)!;
    const startUtc = start.toISOString();
    return { startUtc, label: labelInTz(startUtc, timezone), endUtc: new Date(+start + 1800000).toISOString() };
  }));
function query(text: string, previous?: Parameters<typeof selectBookingSlots>[1]["previous"]) {
  const result = selectBookingSlots(available, { ...options, text, previous });
  return { ...result, slots: result.slots.map(s => s.startUtc) };
}
const days = (text: string) => query(text).slots.map(start => start.slice(8, 10));
const times = (selection: ReturnType<typeof query>) => selection.slots.map(start => timeInTz(start, timezone));

describe("Preferências na oferta de horários", () => {
  it("diversifica dias e filtra antes de limitar a quantidade", () => {
    expect(days("Quais horários disponíveis?")).toEqual(["02", "04", "05"]);
    for (const text of ["Durante a semana não tem horário?", "E na semana?", "Dias úteis", "De segunda a sexta"]) {
      expect(isBookingFollowup(text), text).toBe(true);
      expect(days(text)).toEqual(["04", "05", "06"]);
    }
    expect(days("Fim de semana")).toEqual(["02", "02", "09"]);
    expect(days("amanhã de manhã")).toEqual(["02", "02", "02"]);
    expect(days("depois de amanhã")).toEqual([]);
    expect(days("próxima semana")).toEqual(["04", "05", "06"]);
    expect(days("esta semana")).toEqual(["02", "02", "02"]);
    expect(days("E na terça-feira à tarde?")).toEqual(["05", "05", "05"]);
    expect(days("terça-feira à noite")).toEqual(["05"]);
    expect(days("06/01/2028 às 10h")).toEqual([]);
    expect(days("06/01 às 10")).toEqual(["06"]);
    expect(days("sábado às 10?")).toEqual(["02", "09"]);
  });

  it("refina o período, mostra outras opções e nunca inventa vagas", () => {
    const first = query("Durante a semana não tem horário?");
    const second = query("E à tarde?", first);
    expect(times(second)).toEqual(["14:00", "14:00", "14:00"]);
    const third = query("Tem outros horários?", second);
    expect(times(third)).toEqual(["15:00", "15:00", "15:00"]);
    const fourth = query("Mais opções?", third);
    expect(times(fourth)).toEqual(["17:30", "17:30", "17:30"]);
    expect(times(query("Tem mais tarde?", first))).toEqual(["10:45", "10:45", "10:45"]);
    expect(times(query("Depois das 15?", first))).toEqual(["17:30", "17:30", "17:30"]);
    expect(times(query("A partir das 15h", first))).toEqual(["15:00", "15:00", "15:00"]);
    expect(times(query("antes das 10", first))).toEqual([]);
    expect(times(query("terça-feira às 15:30", first))).toEqual([]);
    expect(query("sábado", second).slots[0]).toBe(available[0]!.startUtc);
    const refresh = selectBookingSlots(available, { ...options, text: "", refreshFilter: second.filter });
    expect(refresh.slots.map(s => s.startUtc)).toEqual(second.slots);
  });

  it("reconhece pedidos de novas opções mesmo sem a palavra 'outros'", () => {
    const first = query("Quais horários têm?");
    for (const message of [
      "Só tem esses horários?", "Só esses mesmo?", "Tem só esses?", "São apenas essas opções?",
      "Não tem mais?", "Tem mais algum?", "Você tem mais horários?", "Tem algo além desses?",
      "Me mostra outras opções, por favor", "E outros dias?", "Tem horários diferentes?",
      "Nenhum desses horários funciona pra mim", "Esses não me servem", "Tem mais opções à tarde?",
    ]) {
      expect(isBookingFollowup(message), message).toBe(true);
      const next = query(message, first);
      expect(next.slots, message).toHaveLength(3);
      expect(next.slots.some(slot => first.slots.includes(slot)), message).toBe(false);
    }
  });

  it("considera o dia, o período e as opções já vistas ao refinar e pedir mais", () => {
    const workdays = query("dias úteis");
    const afternoon = query("Prefiro na parte da tarde", workdays);
    expect(isBookingFollowup("Prefiro na parte da tarde")).toBe(true);
    expect(times(afternoon)).toEqual(["14:00", "14:00", "14:00"]);
    const later = query("Terça depois das 15h", afternoon);
    expect(later.slots.map(s => s.slice(8, 10))).toEqual(["05", "05"]);
    expect(times(later)).toEqual(["17:30", "19:00"]);
    const others = query("Só tem esses horários?", later);
    expect(others.slots).toEqual([]);
    const anotherDay = query("Em outro dia?", others);
    for (const old of [...workdays.slots, ...afternoon.slots, ...later.slots])
      expect(anotherDay.slots.map(s => s.slice(0, 10))).not.toContain(old.slice(0, 10));
    expect(anotherDay.slots).toHaveLength(3);
    const anotherPeriod = query("Tem outro período?", afternoon);
    expect(times(anotherPeriod)).toEqual(["10:45", "10:45", "10:45"]);
    const explicit = query("E no dia 5 às 10?", anotherPeriod);
    expect(isBookingFollowup("E no dia 5 às 10?")).toBe(true);
    expect(explicit.slots).toEqual([workdays.slots[1]]);
    const more = query("Só tem esses?", explicit);
    expect(more.slots.some(s => afternoon.slots.includes(s))).toBe(false);
    expect(times(more)).toEqual(["11:30", "17:30", "19:00"]);
    expect(isBookingFollowup("Só consigo às 10")).toBe(true);
    expect(times(query("Só consigo às 10", workdays))).toEqual(["10:00", "10:00", "10:00"]);
  });

  it("não toma o lugar da IA se o assunto mudou", () => {
    for (const text of ["Qual o valor?", "Tem outro plano?", "Quero falar com um atendente",
      "Terça preciso cancelar", "Preciso reagendar para segunda", "Quanto custa sábado às 10?",
      "Não quero sábado às 10", "Hoje não posso", "bom dia", "o que é CRM?",
      "Só tem esses serviços?", "Tem mais opções de planos?", "Só tem esses horários? E o preço?",
      "Só tem esses horários? Quero um atendente", "Não quero mais", "Não consigo na terça"])
      expect(isBookingFollowup(text), text).toBe(false);
    for (const text of ["Tem mais tarde?", "depois das 15", "quarta-feira de manhã", "outros horários?",
      "Pode ser sábado às 10?", "amanhã às 10:45?", "semana que vem"])
      expect(isBookingFollowup(text), text).toBe(true);
  });

  it("não renova a validade da sugestão anterior nem muda o significado de um número", () => {
    const saturday = available[0]!.startUtc;
    const current = query("durante a semana");
    const offer: Challenge = { code: "123", action: "booking", timezone, slots: current.slots,
      earlier: { slots: [saturday], until: now.getTime() + 1000 } };
    expect(acceptance(offer, "Pode ser sábado às 10", now)).toBe(saturday);
    expect(acceptance(offer, "Pode ser sábado às 10", new Date(+now + 1000))).toBeNull();
    expect(acceptance(offer, "1", now)).toBe(current.slots[0]);
    expect(acceptance(offer, "dia 2", now)).toBeNull();
    expect(acceptance(offer, "às 10", now)).toBeNull();
    expect(acceptance(offer, "Pode ser sábado às 10?", now)).toBeNull();
  });
});
