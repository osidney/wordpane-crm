import { expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { PageControls } from "@/components/ui/page-controls";
import { SessionList } from "@/components/settings/session-list";

it("preserva links de cursor sem inventar o total", () => {
  const html = render(h(PageControls, {previous:null, next:h("a", {href:"?after=b"}, "Próxima")}));
  expect(html).toContain('href="?after=b"');
  expect(html).toContain("disabled");
  expect(html).not.toContain(" de ");
  expect(render(h(PageControls, {previous:null, next:null}))).toBe("");
});

it("limita sessões e mantém a atual visível sem ação de encerramento", () => {
  const items = Array.from({length:247}, (_, i) => ({id:String(i), device:"Teste "+i, current:i===246, at:"2026-12-22T14:00:00Z"}));
  const html = render(h(SessionList,{items, stamp:"Entrada", action:()=>"Encerrar"}));
  expect(html.match(/<li[ >]/g)).toHaveLength(4);
  expect(html.match(/Encerrar/g)).toHaveLength(3);
  expect(html).toContain("Teste 246");
  expect(html).toContain("de 62");
  expect(html).toContain("Sessão atual");
});
