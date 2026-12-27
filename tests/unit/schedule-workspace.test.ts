import { beforeEach, describe, expect, it, vi } from "vitest";
import { agendaLink, dayBounds, packageBalance, safeDay, safeId, safeText, shifts } from "@/components/vertical-scheduling/filters";
import { bookingRange } from "@/app/(app)/esteticas/booking-range";
import { manageSchedule, suggestTimes } from "@/server/vertical-scheduling/actions";
import { manageAesthetics } from "@/app/(app)/esteticas/actions";
import type { PackageRow } from "@/server/vertical-scheduling/service";

const mocks=vi.hoisted(()=>({
  actor:{organizationId:"org",userId:"agent",role:"owner",access:{policy:{modules:{},scope:"all",triage:true}}},
  professional:vi.fn(),service:vi.fn(),book:vi.fn(),contacts:vi.fn(),times:vi.fn(),task:vi.fn(),appointment:vi.fn(),
  redirect:vi.fn(),revalidate:vi.fn(),
}));
vi.mock("next/navigation",()=>({redirect:mocks.redirect,notFound:()=>{throw new Error("404");}}));
vi.mock("next/cache",()=>({revalidatePath:mocks.revalidate}));
vi.mock("@/lib/db",()=>({getSql:()=>({})}));
vi.mock("@/lib/auth/session",()=>({getSessionOrNull:()=>mocks.actor}));
vi.mock("@/server/verticals/access",()=>({requireVertical:()=>mocks.actor}));
vi.mock("@/server/agenda/flag",()=>({agendaEnabled:()=>true}));
vi.mock("@/server/agenda/settings",()=>({getSettings:()=>({timezone:"America/Sao_Paulo"})}));
vi.mock("@/server/agenda/service",()=>({BookingError:class extends Error{}}));
vi.mock("@/server/tasks/access",()=>({tasksEnabled:()=>true}));
vi.mock("@/server/tasks/sources",()=>({TaskLinkError:class extends Error{}}));
vi.mock("@/server/tasks/service",()=>({createTask:mocks.task}));
vi.mock("@/server/aesthetics/service",()=>({
  AestheticsError:class extends Error{},aestheticsEnabled:()=>true,aestheticsAppointments:mocks.appointment,
}));
vi.mock("@/server/vertical-scheduling/service",async original=>({
  ...await original<typeof import("@/server/vertical-scheduling/service")>(),
  editProfessional:mocks.professional,editScheduleService:mocks.service,bookSchedule:mocks.book,
  scheduleContacts:mocks.contacts,availableScheduleSlots:mocks.times,
}));

const id="aaaaa000-0000-4000-8000-000000000000";
const form=(fields:Record<string,string>)=>{
  const data=new FormData();
  for(const [key,value] of Object.entries(fields)) data.set(key,value);
  return data;
};

beforeEach(()=>{
  vi.clearAllMocks();
  mocks.actor.role="owner";
});

describe("Agenda de Clínicas, Barbearias e Estéticas",()=>{
  it("rejeita filtros repetidos, datas impossíveis e identificadores inválidos",()=>{
    expect(safeText(["a","b"])).toBe("");
    expect(safeText("  teste  ",3)).toBe("tes");
    expect(safeDay("2026-02-29")).toBeUndefined();
    expect(safeDay("2028-02-29")).toBe("2028-02-29");
    expect(safeId("não é UUID")).toBeUndefined();
    expect(safeId(id)).toBe(id);
    expect(shifts([7,4,1])).toBe("Seg, Qui, Dom");
  });

  it("converte as duas meias-noites pelo fuso da operação, inclusive em horário de verão",()=>{
    expect(dayBounds("2027-03-14","America/New_York")).toEqual({
      from:"2027-03-14T05:00:00.000Z",to:"2027-03-15T04:00:00.000Z",
    });
    expect(dayBounds(undefined,"America/Sao_Paulo")).toEqual({});
    expect(agendaLink("meet","2027-01-03","a b")).toBe("/agenda?vista=dia&modulo=aesthetics&data=2027-01-03#meet-a%20b");
    expect(agendaLink("clinic","2027-01-03",id)).toContain("#clinic-"+id);
  });

  it("não oferece cortes vencidos, cancelados, concluídos ou reservados",()=>{
    const pack:PackageRow={id,contactId:"c",serviceId:id,service:"Corte",customer:"Ana",used:1,reserved:2,total:5,
      status:"active",expires:"2027-01-03"};
    const day="2027-01-03";
    expect(packageBalance(pack,day).available).toBe(2);
    expect(packageBalance({...pack,reserved:4},day)).toEqual({available:0,label:"Saldo reservado"});
    expect(packageBalance({...pack,status:"cancelled"},day).available).toBe(0);
    expect(packageBalance({...pack,used:5,reserved:0},day).label).toBe("Concluído");
    expect(packageBalance(pack,"2027-01-04").available).toBe(0);
  });

  it("limita a marcação de sessão à interseção entre pacote e Agenda",()=>{
    const pack={startsOn:"2027-04-03",expiresOn:"2027-04-05",status:"scheduled",balance:1};
    expect(bookingRange("2027-04-01","2027-04-08","2027-04-02",pack)).toEqual({
      min:"2027-04-03",max:"2027-04-05",day:"2027-04-03",available:true,
    });
    expect(bookingRange("2027-04-01","2027-04-08","2027-04-05",pack).day).toBe("2027-04-05");
    expect(bookingRange("2027-04-01","2027-04-02",undefined,pack).available).toBe(false);
    expect(bookingRange("2027-04-01","2027-04-08",undefined,{...pack,balance:0}).available).toBe(false);
    expect(bookingRange("2027-04-01","2027-04-08",undefined,{...pack,status:"cancelled"}).available).toBe(false);
  });

  it("confere permissão e contato ativo antes de consultar a disponibilidade",async()=>{
    const input={contact:"c",service:id,professional:id,day:"2027-02-10"};
    mocks.actor.role="member";
    expect(await suggestTimes("clinic",input)).toEqual([]);
    expect(mocks.contacts).not.toHaveBeenCalled();
    mocks.actor.role="owner";
    mocks.contacts.mockResolvedValueOnce([]).mockResolvedValueOnce([{id:"c"}]);
    expect(await suggestTimes("clinic",input)).toEqual([]);
    expect(mocks.times).not.toHaveBeenCalled();
    mocks.times.mockResolvedValueOnce(["09:30"]);
    expect(await suggestTimes("clinic",input)).toEqual(["09:30"]);
    expect(mocks.times).toHaveBeenCalledWith("org","clinic",id,id,"c",input.day);
  });

  it("valida o expediente e grava a edição no catálogo do módulo atual",async()=>{
    const data=form({op:"professional",id,name:"Ana",location:"Centro",specialization:"Corte",opens:"10:00",closes:"09:00"});
    expect((await manageSchedule("barber",{},data)).error).toContain("dia de trabalho");
    data.append("weekday","3");
    expect((await manageSchedule("barber",{},data)).error).toContain("depois da abertura");
    expect(mocks.professional).not.toHaveBeenCalled();
    data.set("closes","18:00");
    await manageSchedule("barber",{},data);
    expect(mocks.professional).toHaveBeenCalledWith("org","barber",id,expect.objectContaining({weekdays:[3]}));
    await manageSchedule("clinic",{},form({op:"service",id,name:"Consulta",price:"120,50",duration:"45"}));
    expect(mocks.service).toHaveBeenCalledWith("org","clinic",id,{name:"Consulta",price:120.5,duration:45});
  });

  it("impede pacote em Clínicas e abre o registro salvo na Barbearia",async()=>{
    const data=form({op:"book",contact:"c",service:id,professional:id,day:"2027-02-10",time:"09:30",packageId:id});
    expect((await manageSchedule("clinic",{},data)).error).toContain("Pacotes");
    expect(mocks.book).not.toHaveBeenCalled();
    mocks.book.mockResolvedValueOnce(id);
    await manageSchedule("barber",{},data);
    expect(mocks.book).toHaveBeenCalledWith("org","barber",expect.objectContaining({packageId:id}),"agent");
    expect(mocks.redirect).toHaveBeenCalledWith("/barbearias?guia=agenda&atendimento="+id+"&dia=2027-02-10#atendimento");
  });

  it("vincula a tarefa de estética ao atendimento da Agenda sem duplicar a solicitação no mesmo dia",async()=>{
    const data=form({op:"followup",source:"appointment",id,dueOn:"2099-01-03"});
    mocks.appointment.mockResolvedValue([{id,bookingId:"booking-1",customer:"Ana",contactId:"c",status:"realizada",procedure:"Limpeza"}]);
    mocks.task.mockResolvedValue({id:"task"});
    await manageAesthetics({},data);
    await manageAesthetics({},data);
    const input=mocks.task.mock.calls[0]?.[1];
    expect(input?.requestId).toMatch(/^[a-f0-9-]{36}$/);
    expect(input?.requestId).toEqual(mocks.task.mock.calls[1]?.[1].requestId);
    expect(input?.links).toEqual([{kind:"contact",id:"c"},{kind:"booking",id:"booking-1"}]);
    data.set("dueOn","2000-01-01");
    expect((await manageAesthetics({},data)).error).toContain("futuro");
    expect(mocks.task).toHaveBeenCalledTimes(2);
  });
});
