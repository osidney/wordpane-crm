import { describe, it, expect, vi } from "vitest";
import { agentCalendar, chooseSlot, shareLimits, withinWindow } from "@/server/agenda/agent-booking";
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
