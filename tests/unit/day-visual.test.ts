import { it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Distribution, distribution } from "@/components/my-day/day-art";

it("calcula as oito faixas a partir dos registros do período, exclui datas inválidas e a data final",()=>{
  expect(distribution([-1,0,1,9,10,40,79,80,NaN],0,80)).toEqual([3,1,0,0,1,0,0,1]);
});
it("omite o gráfico sem dados e usa uma identificação diferente em cada indicador",()=>{
  const render=(slots:number[])=>renderToStaticMarkup(createElement(Distribution,{id:"teste",slots,title:"Tarefas por hora"}));
  expect(render(distribution([],0,80))).toBe("");
  const html=render(distribution([23],0,80));
  expect(html).toContain("Tarefas por hora");
  expect(html).toContain("day-chart-teste");
  expect(html).not.toContain("NaN");
});
