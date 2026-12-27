import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Academias from "@/app/(app)/academias/page";
import Petshops from "@/app/(app)/petshops/page";
import Cardapios from "@/app/(app)/cardapios/page";
import { enrollmentLabel, gymQuery } from "@/app/(app)/academias/filters";
import { EnrollmentFields } from "@/app/(app)/academias/enrollment-fields";
import { availableCredits, petshopQuery } from "@/app/(app)/petshops/filters";
import { ReservationFields } from "@/app/(app)/petshops/reservation-fields";
import { foodQuery, menuMatches, orderFilters } from "@/app/(app)/cardapios/filters";
import type { Product } from "@/lib/food";

const example = vi.hoisted(() => ({
  id:"16b7727d-5594-429c-a489-7b77d7fe0321",
  shop:"f29dedc3-b792-4ce0-a77e-a784c1223700",
  viewer:{ role:"member", organizationId:"org", userId:"user", access:{policy:{scope:"all",triage:true,modules:{} as Record<string,string>}} },
  petshop:vi.fn(), detail:vi.fn(), orders:vi.fn(), enrollments:vi.fn(),
}));
vi.mock("@/lib/auth/session",()=>({getSessionOrNull:async()=>example.viewer}));
vi.mock("@/lib/db",()=>({getSql:()=>()=>{throw new Error("Consulta de dados não prevista");}}));
vi.mock("@/components/ui/activity-bell",()=>({ActivityBell:()=>null}));
vi.mock("@/server/agenda/settings",()=>({getSettings:async()=>({timezone:"America/Sao_Paulo"})}));
vi.mock("@/server/agenda/flag",()=>({agendaEnabled:()=>true}));
vi.mock("@/server/asaas/access",()=>({asaasEnabled:()=>true}));
vi.mock("@/server/tasks/access",()=>({tasksEnabled:async()=>true}));
vi.mock("@/server/customer-portal/access",()=>({portalEnabled:async()=>true}));
vi.mock("@/server/uazapi/settings",()=>({uazEnabled:()=>false}));
vi.mock("@/server/food/ifood",()=>({ifoodOn:()=>false}));
vi.mock("@/server/verticals/access",()=>({requireVertical:async()=>example.viewer}));
vi.mock("@/app/(app)/academias/actions",()=>({manageGym:vi.fn()}));
vi.mock("@/app/(app)/petshops/actions",()=>({savePetshop:vi.fn()}));
vi.mock("@/app/(app)/cardapios/actions",()=>({manageFood:vi.fn(),createFoodShop:vi.fn()}));
vi.mock("@/app/cardapio/[slug]/pedido/[id]/payment",()=>({RefreshFoodOrder:()=>null}));
vi.mock("@/server/gym/service",()=>({
  gymEnabled:async()=>true, gymUnits:async()=>[], gymPlans:async()=>[], gymMemberships:example.enrollments,
  membershipStates:{active:"Ativa",paused:"Pausada",ended:"Encerrada"},cycles:{MONTHLY:"Mensal"},
}));
vi.mock("@/server/petshop/service",()=>({petshopEnabled:async()=>true,petshopWorkspace:example.petshop}));
vi.mock("@/server/food/service",()=>({
  foodShops:async()=>[{id:example.shop,name:"Loja",timezone:"America/Sao_Paulo",published:false}],
  foodQueueTotals:async()=>({new:120,preparing:0,ready:1,dispatched:0}),staffOrders:example.orders,
  orderPageSize:25,staffOrderDetail:example.detail,nextFoodStates:()=>["completed","cancelled"],
}));

const credit={id:"pacote",pet_id:"pet",service_id:"banho",title:"Quatro banhos",purchased_on:"2028-02-01",expires_on:"2028-02-29",credits:4,reserved:2,consumed:1};
const lead={id:"lead",stage:"Proposta",funnel:"Vendas"};
const query=(params:Record<string,string>)=>({searchParams:Promise.resolve(params)});

describe("Academias, pet shops e pedidos",()=>{
  beforeEach(()=>{
    example.viewer.access.policy.modules={gym:"read",food:"read",petshop:"read",calendar:"read"};
    vi.clearAllMocks();
  });

  it("separa vigência, renovação e pausa no limite da data local",()=>{
    const member={status:"active" as const,from:"2028-02-10",until:"2028-02-29"};
    expect(enrollmentLabel(member,"2028-02-01")).toBe("Início futuro");
    expect(enrollmentLabel(member,"2028-02-21")).toBe("Ativa");
    expect(enrollmentLabel(member,"2028-02-22")).toBe("Vence em até 7 dias");
    expect(enrollmentLabel(member,"2028-02-29")).toBe("Vence em até 7 dias");
    expect(enrollmentLabel(member,"2028-03-01")).toBe("Vencida");
    expect(enrollmentLabel({...member,status:"paused"},"2028-03-01")).toBe("Pausada");
  });

  it("aceita somente a negociação correspondente ao contato da matrícula",()=>{
    const html=renderToStaticMarkup(createElement(EnrollmentFields,{
      contacts:[{id:"A",name:"Maria"},{id:"B",name:"Pedro"}],initial:"A",
      leads:[{...lead,contact:"A"},{...lead,id:"outro",contact:"B"}],
    }));
    expect(html).toContain('value="lead"');
    expect(html).not.toContain('value="outro"');
  });

  it("abre a matrícula com o filtro de contato e respeita o acesso de leitura",async()=>{
    example.enrollments.mockResolvedValue([{id:example.id,name:"Maria",from:"2026-01-01",until:"2028-02-29",status:"active",price:9900,cycle:"MONTHLY",plan:"Plano A",unit:"Centro",unitId:example.shop,contactId:"ct_maria"}]);
    const html=renderToStaticMarkup(await Academias(query({guia:"members",matricula:example.id,contato:"ct_maria"})));
    expect(example.enrollments).toHaveBeenCalledWith("org","ct_maria","",expect.objectContaining({id:example.id}));
    expect(html).toContain("modulo=gym&amp;data=2028-02-29");
    expect(html).toContain('id="matricula"');
    expect(html).not.toContain("Registrar renovação");
    expect(html).not.toContain("Abrir ficha de contato");
    expect(html).not.toContain("Acesso ao Portal");
  });

  it("restringe os créditos ao pet, serviço, saldo e vigência na data da reserva",()=>{
    const items=[credit,{...credit,pet_id:"B"},{...credit,service_id:"hotel"},{...credit,reserved:3}];
    expect(availableCredits(items,"pet","banho","2028-02-01")).toEqual([credit]);
    expect(availableCredits(items,"pet","banho","2028-02-29")).toEqual([credit]);
    expect(availableCredits(items,"pet","banho","2028-03-01")).toEqual([]);
    expect(availableCredits(items,"pet","banho","2028-01-31")).toEqual([]);
  });

  it("preenche reserva pelo pacote sem permitir cobrança duplicada ou saída manual no banho",()=>{
    const html=renderToStaticMarkup(createElement(ReservationFields,{
      pets:[{id:"pet",tutor:"A",label:"Tico"}],services:[{id:"banho",category:"grooming",label:"Banho"}],
      packages:[credit],today:"2028-02-01",initial:{pet:"pet",service:"banho",day:"2028-02-29",credit:"pacote"},
      leads:[{...lead,tutor:"A"}],
    }));
    expect(html).toContain('value="pacote" selected=""');
    expect(html).not.toContain('name="lead"');
    expect(html).not.toContain('name="endTime"');
  });

  it("exige uma nova escolha quando o crédito vence, sem criar reserva avulsa silenciosamente",()=>{
    const html=renderToStaticMarkup(createElement(ReservationFields,{
      pets:[{id:"pet",tutor:"A",label:"Tico"}],services:[{id:"banho",category:"grooming",label:"Banho"}],
      packages:[credit],today:"2028-03-01",initial:{pet:"pet",service:"banho",day:"2028-03-01",credit:"pacote"},leads:[],
    }));
    expect(html).toContain("O crédito selecionado está indisponível");
    expect(html).toContain('value="" selected="">Escolha como continuar');
    expect(html).toContain('name="package" value="pacote"');
  });

  it("preserva filtros da reserva e direciona a Agenda para o dia local sem links restritos",async()=>{
    example.petshop.mockResolvedValue({pets:[],services:[],leads:[],contacts:[],packages:[],events:[],bookings:[{
      id:example.id,on_list:true,pet:"Tico",pet_id:example.id,service_name:"Banho",tutor:"Maria",status:"ready",price_cents:9500,
      starts_at:"2028-03-01T01:00Z",ends_at:"2028-03-01T02:00Z",return_task_id:"tarefa",lead_id:"lead",
    }]});
    const html=renderToStaticMarkup(await Petshops(query({guia:"reservas",reserva:example.id,data:"2028-02-29",situacao:"ready"})));
    expect(example.petshop).toHaveBeenCalledWith("org",expect.objectContaining({day:"2028-02-29",status:"ready"}),false,false);
    expect(html).toContain("modulo=petshop&amp;data=2028-02-29");
    expect(html).toContain("situacao=ready&amp;data=2028-02-29");
    expect(html).not.toContain("Abrir tarefa de retorno");
    expect(html).not.toContain("Abrir negociação");
    expect(html).not.toContain("Nova reserva");
  });

  it("abre a oferta vinculada usando o destino do Funil e respeita o acesso a Contatos nas tarefas",async()=>{
    example.viewer.access.policy.modules={petshop:"read",tasks:"operate",pipeline:"read"};
    example.petshop.mockResolvedValue({pets:[],services:[],leads:[],contacts:[],packages:[],events:[],bookings:[{
      id:example.id,on_list:true,pet:"Amora",pet_id:example.id,service_name:"Creche",tutor:"Lia",status:"picked_up",
      starts_at:"2028-03-01T01:00Z",ends_at:"2028-03-01T02:00Z",price_cents:12000,return_task_id:example.shop,lead_id:"neg_55",
    }]});
    const html=renderToStaticMarkup(await Petshops(query({guia:"reservas",reserva:example.id})));
    expect(html).toContain("/pipeline?oferta=neg_55");
    expect(html).not.toContain("Abrir tarefa de retorno");
  });

  it("valida filtros, termos repetidos, datas impossíveis e escopo do contato",()=>{
    expect(gymQuery.parse({data:"2028-02-30",busca:["A","B"]})).toMatchObject({data:undefined,busca:""});
    expect(petshopQuery.parse({data:"2027-02-29",pet:"inválido"})).toMatchObject({data:undefined,pet:undefined});
    const parsed=foodQuery.parse({contato:"ct_1",pagina:"-1",busca:" #45 ",origem:"web",estado:"invalid"});
    expect(orderFilters(parsed,false)).toEqual({busca:"#45",origem:"web"});
    expect(orderFilters(parsed,true)).toEqual({busca:"#45",origem:"web",contato:"ct_1"});
  });

  it("filtra itens e categorias independentemente de acentos",()=>{
    const item:Product={id:"a",name:"Açaí",category:"Sobremesas",available:true,description:"",photo:"",price:1000,recipe:{sizes:[],groups:[]}};
    const other={...item,id:"b",available:false};
    expect(menuMatches([item,other],"ACAI","disponivel")).toEqual([item]);
    expect(menuMatches([item,other],"sobremesa","esgotado")).toEqual([other]);
  });

  it("abre o pedido fora da página atual sem expor a conversa, cobrança ou cardápio em rascunho",async()=>{
    example.orders.mockResolvedValue([]);
    example.detail.mockResolvedValue({id:example.id,number:"80",source:"web",state:"ready",payState:"paid",total:2900,
      fulfillment:"pickup",buyer:"Ana",lines:[],events:[{id:"1",state:"receipt",at:"2028-03-01T01:00Z"}],
      estimate:"2028-03-01T01:00Z",conversation:"c1",contact:"ct_1",paymentUrl:"https://example.org"});
    const html=renderToStaticMarkup(await Cardapios(query({loja:example.shop,pedido:example.id,estado:"new",pagina:"2",contato:"ct_1"})));
    expect(example.orders).toHaveBeenCalledWith("org",example.shop,undefined,expect.objectContaining({state:"new",page:2}));
    expect(example.detail).toHaveBeenCalledWith("org",example.shop,example.id,undefined);
    expect(html).toContain("Pedido #80");
    expect(html).toContain("Pagamento recebido");
    expect(html).toContain("modulo=food&amp;data=2028-02-29");
    expect(html).toContain("estado=new&amp;pagina=2#fila");
    expect(html).not.toMatch(/Abrir conversa|Abrir contato|Ver cobrança Pix|Acompanhamento público|Pausar novos pedidos/);
  });
});
