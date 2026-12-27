import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { accountLinks, accountQuery, projectLinks, projectQuery } from "@/lib/agency-portfolio";
import { caseFilters, caseHrefWithFilters, casesHref, deadlineFilters, deadlinesHref } from "@/lib/legal-portfolio";
import { DeadlineCards } from "@/app/(app)/advocacia/case-workspace";
import { Search } from "@/app/(app)/agencias/workspace";
import type { LegalDeadline } from "@/server/legal/workspace";

vi.mock("@/app/(app)/advocacia/actions",()=>({editLegalWorkspace:vi.fn(),editLegal:vi.fn()}));
vi.mock("@/app/(app)/agencias/actions",()=>({agencyAction:vi.fn()}));
const read = (href:string)=>Object.fromEntries(new URL(href,"https://crm.invalid").searchParams);
const id = "402e30f4-dd27-44a1-b873-77821f5677f1";

describe("Carteiras de clientes, projetos e casos",()=>{
  it("mantém a busca da conta independente do contato a vincular",()=>{
    const state=accountQuery.parse({busca:"  Santos & Luz  ",filtro:"ajustes",pagina:"3"});
    const start=accountLinks(state);
    const selected=accountQuery.parse({...read(start.account(id)),busca:"Paula"});
    const links=accountLinks(selected);
    expect(links.list()).toBe("/agencias?busca=Santos+%26+Luz&filtro=ajustes&pagina=3");
    expect(links.list("atrasos",1)).toBe("/agencias?busca=Santos+%26+Luz&filtro=atrasos");
    const form=renderToStaticMarkup(createElement(Search,{search:selected.busca,label:"Buscar contato",account:id,context:links.context}));
    expect(form).toContain('name="carteira" value="Santos &amp; Luz"');
    expect(form).toContain('value="Paula"');
    expect(form).toContain('pagina=3#contatos');
  });
  it("preserva o filtro de projetos ao trocar de aba e valida parâmetros",()=>{
    const state=projectQuery.parse({busca:"Ana + B",situacao:"late",pagina:"2"});
    const next=projectLinks(state).project(id,"entregas");
    expect(read(next)).toMatchObject({projeto:id,guia:"entregas"});
    expect(projectQuery.parse(read(next))).toEqual(state);
    expect(projectLinks(projectQuery.parse({pagina:"-2",situacao:"constructor"})).list()).toBe("/projetos");
    expect(projectLinks(state).list("all",1)).toBe("/projetos?busca=Ana+%2B+B");
  });
  it("volta da ficha jurídica à busca e etapa anteriores",()=>{
    const state=caseFilters({busca:"Alice",status:"active",fila:"mine",pagina:"3"});
    expect(casesHref(caseFilters(read(caseHrefWithFilters(id,state))))).toBe(casesHref(state));
    expect(deadlineFilters({prazo:"constructor",pagina:"-8"})).toEqual({queue:"all",page:1});
    expect(deadlineFilters(read(deadlinesHref("late",4)))).toEqual({queue:"late",page:4});
  });
});

describe("Central de prazos",()=>{
  const date=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo"});
  const render=(agenda:boolean,internalAt:Date|null)=>renderToStaticMarkup(createElement(DeadlineCards,{
    items:[{id,caseId:"caso",caseTitle:"Revisão",title:"Conferir",at:new Date("2031-09-05T16:00Z"),
      internalAt,state:"pending",source:"djen",process:null,assignee:null,publicationAt:null,
      secondReview:false,confirmedBy:null,reviewedAt:null,taskId:null} satisfies LegalDeadline],
    timezone:"America/Sao_Paulo",date,agenda,origin:deadlinesHref("pending",3),
  }));
  it("usa o dia local do primeiro prazo e abre o registro correspondente",()=>{
    const early=render(true,new Date("2031-09-05T01:00Z"));
    expect(early).toContain('modulo=legal&amp;data=2031-09-04#legal-'+id+'-internal');
    expect(early).toContain('prazo=pending&amp;pagina=3&amp;caso=caso&amp;secao=prazos#prazo-'+id);
    expect(render(true,new Date("2031-09-10T00:00Z"))).toContain('data=2031-09-05#legal-'+id+'"');
  });
  it("não oferece acesso à Agenda sem autorização",()=>{
    expect(render(false,null)).not.toContain('/agenda?');
  });
});
