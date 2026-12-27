import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup as render } from "react-dom/server";
import Academias from "@/app/(app)/academias/page";
import Petshops from "@/app/(app)/petshops/page";
import Agro from "@/app/(app)/agro/page";
import { petshopQuery } from "@/app/(app)/petshops/filters";
import { gymQuery } from "@/app/(app)/academias/filters";

const sample = vi.hoisted(() => ({
  actor: { role: "member", organizationId: "org", userId: "user",
    access: { policy: { scope: "all", triage: true, modules: {} as Record<string,string> } } },
  classes: vi.fn(), enrollments: vi.fn(), attention: vi.fn(), shop: vi.fn(), quotes: vi.fn(), properties: vi.fn(),
}));
vi.mock("@/lib/auth/session",()=>({ getSessionOrNull:async()=>sample.actor }));
vi.mock("@/server/verticals/access",()=>({ requireVertical:async()=>sample.actor }));
vi.mock("@/server/uazapi/settings",()=>({uazEnabled:()=>false}));
vi.mock("@/lib/db",()=>({ getSql:()=>()=>{ throw new Error("Consulta sem autorização"); } }));
vi.mock("@/server/agenda/settings",()=>({ getSettings:async()=>({timezone:"America/Sao_Paulo"}) }));
vi.mock("@/server/agenda/flag",()=>({ agendaEnabled:()=>true }));
vi.mock("@/server/asaas/access",()=>({ asaasEnabled:()=>true }));
vi.mock("@/server/tasks/access",()=>({ tasksEnabled:async()=>true }));
vi.mock("@/server/customer-portal/staff",()=>({ canManagePortal:()=>false }));
vi.mock("@/server/proposals/access",()=>({ proposalsEnabled:async()=>true }));
vi.mock("@/server/proposals/service",()=>({ listProducts:async()=>[] }));
vi.mock("@/app/(app)/academias/actions",()=>({ manageGym:vi.fn() }));
vi.mock("@/app/(app)/petshops/actions",()=>({ savePetshop:vi.fn() }));
vi.mock("@/app/(app)/agro/actions",()=>({ saveAgro:vi.fn() }));
vi.mock("@/server/gym/service",()=>({
  gymEnabled:async()=>true, gymUnits:async()=>[], gymPlans:async()=>[], gymMemberships:sample.enrollments,
  gymClasses:sample.classes, gymAttention:sample.attention, gymOverview:async()=>({active:12,expiring:3,upcoming:2}),
  membershipStates:{active:"Ativa"}, cycles:{MONTHLY:"Mensal"},
}));
vi.mock("@/server/petshop/service",()=>({ petshopEnabled:async()=>true, petshopWorkspace:sample.shop }));
vi.mock("@/server/agro/service",()=>({
  properties:sample.properties, agroQuotes:sample.quotes, agroPageSize:24,
  agroSummary:async()=>({ farms:{count:20,people:10,area:18}, quotes:{draft:2,accepted:5,published:8,followup:1} }),
}));

const id="e6203879-28a2-4fdc-80aa-67a971d209ee";
const params=(values:Record<string,string>={})=>({searchParams:Promise.resolve(values)});
type AgroSearch = Awaited<Parameters<typeof Agro>[0]["searchParams"]>;
const agroParams=(values:Partial<AgroSearch>)=>({
  searchParams:Promise.resolve<AgroSearch>({guia:"propriedades",busca:"",situacao:"",lista:"1",pagina:"1",...values}),
});
const quote={id,title:"Plantio",propertyId:id,property:"Fazenda",customerName:"Ana",totalCents:5000,
  validUntil:"2028-03-01",status:"published",sent:true,returnOn:"2028-02-29"};

beforeEach(()=>{
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date("2028-02-29T20:00:00Z"));
  vi.clearAllMocks();
  sample.actor.access.policy.modules={gym:"read",petshop:"read",agro:"read",contacts:"read",proposals:"read"};
  sample.classes.mockResolvedValue([]);
  sample.attention.mockResolvedValue([]);
  sample.quotes.mockResolvedValue([quote]);
  sample.properties.mockResolvedValue([{id,name:"Fazenda",contacts:[{id:"ana",name:"Ana"}]}]);
  sample.shop.mockResolvedValue({overview:{today:0,pets:1,ready:0},bookings:[],pets:[],services:[],packages:[],
    renewals:[{id,pet_id:id,service_id:id,contact_id:"ana",pet:"Luna",service:"Banho",active:true,
      task:null,due:"2028-02-28",total:21,tutor:"Ana"}]});
});
afterEach(()=>{ vi.useRealTimers(); });

describe("Academias",()=>{
  it("os atalhos aplicam o período anunciado, sem incluir cobranças restritas",async()=>{
    const overview=render(await Academias(params()));
    expect(overview).toContain("guia=members&amp;situacao=expiring");
    expect(overview).toContain("guia=classes&amp;proximas=1");
    expect(sample.attention).toHaveBeenCalledWith("org","America/Sao_Paulo",false);
    await Academias(params({guia:"classes",proximas:"1"}));
    expect(sample.classes).toHaveBeenLastCalledWith("org",undefined,undefined,expect.objectContaining({upcoming:true}));
    expect(gymQuery.parse({proximas:"0"}).proximas).toBeUndefined();
  });
  it("permite iniciar o contato e planejar retorno só com acesso ao destino",async()=>{
    sample.enrollments.mockResolvedValue([{id,contactId:"ana",name:"Ana",plan:"Plano",unit:"Centro",
      from:"2028-02-01",until:"2028-03-01",status:"active",price:3000,cycle:"MONTHLY"}]);
    const membership=params({guia:"members",matricula:id});
    const restricted=render(await Academias(membership));
    expect(restricted).not.toMatch(/Abrir conversa|Planejar retorno/);
    Object.assign(sample.actor.access.policy.modules,{tasks:"operate",inbox:"read"});
    const full=render(await Academias(membership));
    expect(full).toContain("/inbox?contact=ana");
    expect(full).toContain("/tarefas?nova=1&amp;tipo=contact&amp;origem=ana");
  });
});

describe("Retornos de pets",()=>{
  it("mantém a página e o tutor e impede ações para leitura",async()=>{
    const html=render(await Petshops(params({tutor:"ana",retornos:"2"})));
    expect(sample.shop).toHaveBeenCalledWith("org",expect.objectContaining({renewalPage:2,tutor:"ana"}),false,false);
    expect(html).toContain("tutor=ana&amp;retornos=3#retornos");
    expect(html).not.toMatch(/Criar tarefa de retorno|Agendar retorno/);
    expect(petshopQuery.parse({retornos:"-2"}).retornos).toBe(1);
  });
  it("preenche pet, serviço e data local ao reagendar um retorno atrasado",async()=>{
    Object.assign(sample.actor.access.policy.modules,{petshop:"operate",tasks:"operate"});
    const html=render(await Petshops(params()));
    expect(html).toContain("Em atraso");
    expect(html).toContain("pet="+id+"&amp;tutor=ana&amp;servico="+id+"&amp;data=2028-02-29#nova-reserva");
    expect(html).toContain("Criar tarefa de retorno");
  });
});

describe("Agro",()=>{
  it("preserva o contato, a busca e a página ao abrir e fechar a propriedade",async()=>{
    const list=render(await Agro(agroParams({busca:"café",contato:"ana",pagina:"3"})));
    expect(list).toContain("propriedade="+id+"&amp;contato=ana&amp;busca=caf%C3%A9&amp;lista=3");
    const detail=render(await Agro(agroParams({busca:"café",contato:"ana",propriedade:id,lista:"3"})));
    expect(detail).toContain("/agro?contato=ana&amp;busca=caf%C3%A9&amp;pagina=3");
    expect(sample.quotes).toHaveBeenCalledWith("org","",1,id,undefined);
  });
  it("filtra os retornos da proposta e respeita a permissão da Agenda",async()=>{
    const query=agroParams({guia:"cotacoes",situacao:"followup"});
    const limited=render(await Agro(query));
    expect(sample.quotes).toHaveBeenCalledWith("org","",1,undefined,"followup");
    expect(limited).toContain("Retorno hoje");
    expect(limited).not.toContain("/agenda?");
    sample.actor.access.policy.modules.calendar="read";
    const html=render(await Agro(query));
    expect(html).toContain("2028-02-29#proposal-"+id+"-retorno");
    expect(html).toContain("2028-03-01#proposal-"+id);
  });
  it("remove retornos de cotações já vencidas",async()=>{
    sample.quotes.mockResolvedValue([{...quote,validUntil:"2028-02-28"}]);
    const html=render(await Agro(agroParams({guia:"cotacoes"})));
    expect(html).toContain("Vencida");
    expect(html).not.toContain("Retorno hoje");
  });
});
