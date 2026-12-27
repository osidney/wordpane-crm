import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { showBusinessHub } from "@/lib/business-access";
import { businessOverview, businessPage } from "@/lib/business-overview";
import { BusinessHubVisible } from "@/components/ui/business-hub-link";
import { PageHeader } from "@/components/ui/page-header";
import { queueMetricFilters, foodQuery, orderFilters } from "@/app/(app)/cardapios/filters";
import type { AgendaEntry } from "@/server/agenda/events";
import type { CrmAccess } from "@/lib/auth/crm-access";

const today = "2026-12-27";
const visit: AgendaEntry = {
  kind:"clinic", id:"a", status:"Agendada", name:"Consulta", customer:"João", owner:"Júlia",
  recordHref:"/clinicas?atendimento=a", day:today, time:"09:00", description:"",
};

it("requer dois módulos de negócio ativos e distintos com permissão de leitura",()=>{
  const owner = {role:"owner"};
  expect(showBusinessHub(owner,["marketing","projects","projects","tasks"])).toBe(false);
  expect(showBusinessHub(owner,["projects","gym"])).toBe(true);
  const access:CrmAccess = {memberId:"a",confidential:false,policy:{
    scope:"all",triage:false,actions:[],modules:{ projects:"read", food:"none", gym:"operate" },
  }};
  expect(showBusinessHub({role:"member",access},["food","projects","gym"])).toBe(false);
  access.policy!.triage=true;
  expect(showBusinessHub({role:"member",access},["food","projects"])).toBe(false);
  expect(showBusinessHub({role:"member",access},["food","projects","gym"])).toBe(true);
});

it("só oferece o painel em páginas de negócios com acesso a mais de um módulo",()=>{
  for (const visible of [true,false]) for(const businessModule of [true,false]){
    const html=renderToStaticMarkup(createElement(BusinessHubVisible.Provider,{value:visible},
      createElement(PageHeader,{title:"Projetos",businessModule})));
    expect(html.includes('href="/negocios"')).toBe(visible && businessModule);
  }
});

it("filtra a programação sem incluir testes, módulos indisponíveis ou atividades sem ficha",()=>{
  const entries=[visit,{...visit,recordHref:"/agro"},{...visit,isTest:true},{...visit,recordHref:undefined},
    {...visit,id:"b",day:"2026-12-28",attention:true,recordHref:"/cardapios?pedido=1"}];
  const result = businessOverview(entries,["clinic","food"],today,{periodo:"atencao",busca:" joao "});
  expect(result.counts).toEqual({semana:2,hoje:1,atencao:1});
  expect(result.rows.map(r=>r.href)).toEqual(["/cardapios?pedido=1"]);
  expect(businessOverview(entries,["clinic","food"],today,{modulo:"clinic",busca:"julia"}).counts.semana).toBe(1);
  expect(businessOverview(entries,["clinic"],today,{busca:"Matheus"}).rows).toEqual([]);
});

it("mostra os itens após o décimo e corrige páginas inválidas",()=>{
  const entries=Array.from({length:23},(_,i)=>({...visit,id:String(i)}));
  const page=businessOverview(entries,["clinic"],today,{pagina:"90",periodo:"hoje"});
  expect(page.page).toBe(3);
  expect(page.rows.map(r=>r.entry.id)).toEqual(["20","21","22"]);
  expect(businessPage("-1")).toBe(1);
  expect(businessPage("1.5")).toBe(1);
});

it("a troca de indicador da cozinha preserva a busca, a origem e o contato autorizados",()=>{
  const raw=foodQuery.parse({contato:"cliente",busca:"Café",origem:"web",estado:"new",pagina:"3"});
  const initial=orderFilters(raw,true);
  const late=queueMetricFilters(initial,"atrasados");
  expect(late).toEqual({busca:"Café",origem:"web",contato:"cliente",prazo:"atrasados"});
  expect(queueMetricFilters(late,"atrasados")).toEqual({busca:"Café",origem:"web",contato:"cliente"});
  expect(queueMetricFilters(orderFilters(raw,false),"ready")).toEqual({busca:"Café",origem:"web",estado:"ready"});
  expect(initial.pagina).toBe("3");
});

it("distingue previsão de entrega de revisão ou atraso",()=>{
  const order = {...visit,kind:"order" as const,recordHref:"/cardapios?pedido=1"};
  const entries=[
    {...order,id:"1",status:"Entrega · previsão",attention:false},
    {...order,id:"2",status:"Entrega · fora do prazo",attention:true},
    {...order,id:"3",status:"Em revisão"},
  ];
  const result=businessOverview(entries,["food"],today,{periodo:"atencao"});
  expect(result.rows.map(row=>row.entry.id)).toEqual(["2","3"]);
});
