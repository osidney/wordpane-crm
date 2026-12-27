import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VisitRow } from "@/components/vertical-scheduling/visit-row";
import { ReturnFilter, ReturnStatus } from "@/components/vertical-scheduling/returns";
import { VisitProcedure } from "@/app/(app)/esteticas/procedure";

describe("Fluxo de atendimentos de Clínicas, Barbearias e Estéticas", () => {
  it("identifica a consulta selecionada com hora e dia da empresa, sem descartar filtros", () => {
    const date = new Intl.DateTimeFormat("pt-BR", {dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"});
    const html = renderToStaticMarkup(createElement(VisitRow, {
      href:"/clinicas?guia=agenda&situacao=valid&atendimento=1#atendimento", selected:true,
      starts:"2027-01-01T00:35:00Z", date, customer:"Bia", details:"Consulta · Lívia", state:"confirmed", label:"Confirmado",
    }));
    expect(html).toContain("21:35");
    expect(html).toContain("31/12/2026");
    expect(html).toContain('aria-current="true"');
    expect(html).toContain("situacao=valid&amp;atendimento=1#atendimento");
    expect(html).toContain("Confirmado");
  });

  it.each([
    ["2027-02-10",false,"Pendente desde 10/02/2027"],
    ["2027-02-12",false,"Retorno hoje"],
    ["2027-02-14",false,"Retorno em 14/02/2027"],
    ["2027-02-10",true,"Já agendado"],
  ] as const)("mostra a situação do retorno em %s (reservado %s)", (due,pending,expected) => {
    const html = renderToStaticMarkup(createElement(ReturnStatus,{due,pending,today:"2027-02-12"}));
    expect(html).toContain(expected);
  });

  it("permite remover o filtro de pendências e voltar ao mesmo cliente", () => {
    const html = renderToStaticMarkup(createElement(ReturnFilter,{
      active:true, href:"/barbearias?guia=acompanhamento&contato=42",
    }));
    expect(html).toContain("Mostrar todos");
    expect(html).toContain("contato=42#retornos");
  });

  it("um procedimento longo ainda permite uma avaliação na Agenda", () => {
    const html = renderToStaticMarkup(createElement(VisitProcedure,{
      slotMinutes:30, procedures:[{id:"1",name:"Limpeza",duration:60}],
    }));
    expect(html).toContain("Limpeza");
    expect(html).not.toContain("disabled");
    expect(html).toContain('value="evaluation"');
  });
});
