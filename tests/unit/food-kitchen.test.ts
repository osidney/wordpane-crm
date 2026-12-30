import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dueLabel, kitchenStep, KitchenLanes, receiptText, serviceLabel } from "@/app/(app)/cardapios/kitchen";
import { foodQuery, orderFilters, queueMetricFilters } from "@/app/(app)/cardapios/filters";
import { couponFields, riderFields, assignRider } from "@/server/food/operations";
import { approvedAudience, foodCampaignConnections, foodCampaignDraft } from "@/server/food/campaigns";
import type { Order, Shop } from "@/server/food/service";

const fixture=vi.hoisted(()=>({
  sql:vi.fn(),senders:vi.fn(),candidates:vi.fn(),enabled:vi.fn(),
}));
vi.mock("@/lib/db",()=>({getSql:()=>({begin:(cb:(tx:unknown)=>unknown)=>cb(fixture.sql)})}));
vi.mock("@/lib/env",()=>({getEnv:()=>({APP_BASE_URL:"https://loja.exemplo.test"})}));
vi.mock("@/server/campaigns/service",()=>({enabled:fixture.enabled,senders:fixture.senders,candidates:fixture.candidates}));
vi.mock("@/app/(app)/cardapios/actions",()=>({manageFood:vi.fn()}));

const id="2405c7f3-8e0c-4396-a1e4-c6fd4d9dea33";
const shop={id:"78a5e92d-ddb9-48d3-a43d-8f7be016232d",org:"company",name:"Cantina",published:true,slug:"cantina",timezone:"America/Sao_Paulo"} as Shop;
const order={
  id,org:shop.org,shop:shop.id,number:"184",buyer:"Marina",state:"new",fulfillment:"delivery",source:"whatsapp",owner:"store",
  payment:"pix",payState:"paid",estimate:"2026-12-29T16:35:00Z",conversation:"private-link",
  lines:[{name:"Pizza",qty:2,cents:2000,size:"Grande",extras:["Borda"],note:"Sem alho"}],
  notes:"Tocar campainha",address:"Rua da Serra",fee:400,discount:500,total:3900,
} as Order;
const date=new Intl.DateTimeFormat("pt-BR",{timeZone:shop.timezone,dateStyle:"short",timeStyle:"short"});
const now=Date.parse("2026-12-29T16:30:00Z");
const rider="614886ee-3adf-422f-9513-40177b86c23f";
const owner={role:"owner",organizationId:shop.org};
const eligible={id:"a",phone:"5511998881234",allowed:true,reason:""};

beforeEach(()=>{
  vi.resetAllMocks();
  fixture.enabled.mockResolvedValue(true);
  fixture.senders.mockResolvedValue([{id:"meta"},{id:"uaz:loja"}]);
});

describe("Operação da cozinha",()=>{
  it("mantém o quadro e o filtro de origem ao alterar uma etapa",()=>{
    const query=foodQuery.parse({visao:"cozinha",origem:"web",pagina:2,contato:"c"});
    expect(queueMetricFilters(orderFilters(query,true),"ready")).toEqual({visao:"cozinha",estado:"ready",origem:"web",contato:"c"});
  });
  it("calcula prazos de entregas imediatas e agendadas",()=>{
    expect(dueLabel(order,now)).toEqual({late:false,text:"Faltam 5 min"});
    expect(dueLabel({...order,scheduled:"2026-12-29T14:25:00Z"},now)).toEqual({late:true,text:"Atraso de 2 h 05 min"});
  });
  it("avança pedidos pagos e mantém os pendentes e os comandos em trânsito fora das ações rápidas",()=>{
    expect(kitchenStep(order,now)).toMatchObject({next:"preparing"});
    expect(kitchenStep({...order,state:"awaiting"},now)).toBeUndefined();
    expect(kitchenStep({...order,state:"ready",fulfillment:"pickup",payState:"onsite"},now)).toBeUndefined();
    expect(kitchenStep({...order,state:"ready"},now)).toMatchObject({next:"dispatched"});
    expect(kitchenStep({...order,state:"ready",source:"ifood",owner:"ifood"},now)).toBeUndefined();
    expect(kitchenStep({...order,state:"ready",command:"despachar",commandAt:new Date(now-1000).toISOString()},now)).toBeUndefined();
    expect(kitchenStep({...order,state:"dispatched"},now)?.label).toBe("Confirmar entrega");
  });
  it("monta comanda com custos do pedido, mesa e observações sem expor a conversa",()=>{
    const ticket=receiptText(order,shop,date,"Lia");
    expect(ticket).toContain("2 × Pizza · Grande");
    expect(ticket).toContain("Sem alho");
    expect(ticket).toContain("Entregador · Lia");
    expect(ticket).toContain("39,00");
    expect(ticket).not.toContain("private-link");
    expect(serviceLabel({...order,fulfillment:"table",tableNumber:8})).toBe("Mesa 8");
  });
  it("exibe as três colunas sem permitir edição ou link para a conversa em modo de leitura",()=>{
    const html=renderToStaticMarkup(createElement(KitchenLanes,{
      shop,orders:[order],when:date,detail:()=>"/pedido",assignments:new Map(),write:false,inbox:false,
    }));
    expect(html).toMatch(/Novos.*Em preparo.*Expedição/);
    expect(html).toContain("Marina");
    expect(html).not.toMatch(/Aceitar e preparar|private-link/);
  });
  it("valida o celular, o entregador ativo e impede substituição após despacho",async()=>{
    expect(riderFields.parse({name:"Lia",phone:"+55 (11) 99888-1234"}).phone).toBe("11998881234");
    expect(riderFields.safeParse({name:"Lia",phone:"123"}).success).toBe(false);
    fixture.sql.mockResolvedValueOnce([]);
    await expect(assignRider(shop.org,shop.id,{order:id,rider,previous:""})).rejects.toThrow("ativo");
    expect(fixture.sql).toHaveBeenCalledTimes(1);
    fixture.sql.mockResolvedValueOnce([{id:rider}]).mockResolvedValueOnce([]);
    await expect(assignRider(shop.org,shop.id,{order:id,rider,previous:""})).rejects.toThrow("mudou");
    expect(fixture.sql.mock.lastCall?.[0].join("")).toContain("state in ('new','preparing','ready')");
    expect(fixture.sql.mock.lastCall).toEqual(expect.arrayContaining([shop.org,shop.id,id,rider]));
  });
  it("converte reais para centavos uma única vez e limita os cupons",()=>{
    const data={code:"verao_26",kind:"fixed",minimum:"100,00",value:"4,95"};
    expect(couponFields.parse(data)).toMatchObject({code:"VERAO_26",minimum:10000,value:495});
    expect(couponFields.safeParse({...data,kind:"percent",value:"101"}).success).toBe(false);
    expect(couponFields.safeParse({...data,expires:"2027-02-29"}).success).toBe(false);
    expect(couponFields.safeParse({...data,value:"0"}).success).toBe(false);
    expect(couponFields.safeParse({code:"FRETE",kind:"delivery"}).success).toBe(true);
  });
});

describe("Campanhas do cardápio",()=>{
  it("exclui números repetidos, contatos sem consentimento e bloqueados",()=>{
    expect(approvedAudience([eligible,{...eligible,id:"b",phone:"551198881234"},
      {...eligible,id:"c",phone:"5511912345678",allowed:null},{...eligible,id:"d",phone:"5511900000000",reason:"Bloqueado"}])).toEqual(["a"]);
  });
  it("exige escopo da loja, conexão válida, permissão para operar e módulo ativo",async()=>{
    expect(await foodCampaignConnections({role:"member",organizationId:shop.org})).toBeNull();
    await expect(foodCampaignDraft(owner,{...shop,org:"other"},{sender:"meta",kind:"birthday"})).rejects.toThrow();
    await expect(foodCampaignDraft(owner,shop,{sender:"fake",kind:"repeat"})).rejects.toThrow("permissões");
    fixture.enabled.mockResolvedValue(false);
    expect(await foodCampaignConnections(owner)).toBeNull();
    expect(fixture.sql).not.toHaveBeenCalled();
  });
  it.each(["birthday","repeat","inactive"])("cria apenas rascunho manual para %s",async(kind)=>{
    fixture.sql.mockImplementation((parts:string[])=>parts.join("").includes("select c.id")?[{id:"a"}]:[]);
    fixture.candidates.mockResolvedValue([eligible]);
    const sender=kind==="birthday"?"meta":"uaz:loja";
    expect(await foodCampaignDraft(owner,shop,{sender,kind})).toMatch(/^[\da-f-]{36}$/);
    const write=fixture.sql.mock.lastCall!;
    expect(write[0].join("")).toContain("insert into wa_campaign");
    expect(write[0].join("")).toContain("'draft'");
    const spec=JSON.parse(write[4]);
    expect(spec.contactIds).toEqual(["a"]);
    if(sender==="meta")expect(spec.first).toEqual({kind:"meta",model:"",variables:[]});
    else expect(spec.first.body).toContain("https://loja.exemplo.test/cardapio/cantina");
    expect(fixture.candidates).toHaveBeenCalledWith(shop.org,sender,expect.anything(),["a"],undefined,fixture.sql);
  });
  it("não transforma uma seleção vazia em campanha para toda a base",async()=>{
    fixture.sql.mockResolvedValue([{id:"a"}]);
    fixture.candidates.mockResolvedValue([]);
    await expect(foodCampaignDraft(owner,shop,{sender:"meta",kind:"repeat"})).rejects.toThrow("autorização");
    expect(fixture.sql.mock.calls.some(call=>call[0].join("").includes("insert into wa_campaign"))).toBe(false);
  });
});
