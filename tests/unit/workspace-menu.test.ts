import { expect, it } from "vitest";
import {
  appNavGroups,
  orderNavGroups,
  CUSTOM_MENU,
  MENU_SEPARATOR,
} from "@/lib/nav";
import { workspaceMenu, menuMatches } from "@/lib/workspace-menu";

const groups = appNavGroups({
  role: "owner",
  tasks: true,
  commerce: true,
  forms: true,
  campaigns: true,
  marketing: true,
  agenda: true,
  prospecting: true,
  proposals: true,
  mailbox: true,
  recurring: true,
});
it("organiza a navegação com seis favoritos e preserva todas as entradas autorizadas uma única vez", () => {
  const { pinned, sections } = workspaceMenu(groups, undefined, false);
  expect(pinned.map((i) => i.href)).toEqual([
    "/meu-dia",
    "/inbox",
    "/tarefas",
    "/agenda",
    "/pipeline",
    "/contacts",
  ]);
  expect(sections.map((s) => s.label)).toEqual([
    "Comercial",
    "Marketing",
    "Atendimento",
    "Financeiro",
    "Gestão",
  ]);
  expect(
    [...pinned, ...sections.flatMap((s) => s.items)].map((i) => i.href).sort(),
  ).toEqual(groups.flatMap((g) => g.items.map((i) => i.href)).sort());
});
it("não concede atalhos a módulos inacessíveis e permite zerar favoritos", () => {
  const limited = appNavGroups({ role: "member", marketing: true });
  expect(
    workspaceMenu(limited, ["/marketing", "/redes-sociais"], false).pinned,
  ).toEqual([]);
  expect(workspaceMenu(limited, [], false).pinned).toEqual([]);
});
it("mantém favoritos sociais ao alternar para a rota antiga", () => {
  const limited = appNavGroups({ role: "member", instagramAutomations: true });
  expect(
    workspaceMenu(limited, ["/redes-sociais"], false).pinned.map((i) => i.href),
  ).toEqual(["/automacoes-instagram"]);
});
it("preserva a ordem manual com separadores", () => {
  const ordered = orderNavGroups(groups, [
    CUSTOM_MENU,
    "/recorrencias",
    "/contacts",
    MENU_SEPARATOR,
    "/meu-dia",
    "/agenda",
  ]);
  const { pinned, sections } = workspaceMenu(
    ordered,
    ["/agenda", "/contacts"],
    true,
  );
  expect(pinned.map((i) => i.href)).toEqual(["/contacts", "/agenda"]);
  expect(sections[0]?.items.map((i) => i.href)).toEqual(["/recorrencias"]);
  expect(sections[1]?.items[0]?.href).toBe("/meu-dia");
});
it("busca nomes e categorias sem acentos e em qualquer ordem", () => {
  expect(menuMatches("Prospecção Comercial", "comercial PROSPECCAO")).toBe(
    true,
  );
  expect(menuMatches("Prospecção Comercial", "contatos")).toBe(false);
});

it("mantém nomes próprios e separadores, sem duplicar links ou revelar itens restritos", () => {
  const saved = [CUSTOM_MENU, "@grupo:Vendas e rotina", "/agenda", MENU_SEPARATOR, "/propostas",
    MENU_SEPARATOR, "@grupo:Relacionamento", "/contacts", "/inbox", "/inbox", "/nao-existe"];
  const arranged = orderNavGroups(groups, saved);
  const view = workspaceMenu(arranged, ["/inbox"], true);
  expect(view.sections[0]?.label).toBe("Vendas e rotina");
  expect(view.sections[0]?.dividers).toEqual(["/propostas"]);
  expect(view.sections[1]?.separated).toBe(true);
  expect(view.sections[1]?.label).toBe("Relacionamento");
  expect(view.sections[1]?.items.map(i=>i.href)).toEqual(["/contacts"]);
  expect([...view.pinned,...view.sections.flatMap(g=>g.items)].map(i=>i.href).sort())
    .toEqual(groups.flatMap(g=>g.items.map(i=>i.href)).sort());
  const limited = workspaceMenu(orderNavGroups(appNavGroups({role:"member",agenda:false}), saved),[],true);
  expect(limited.sections.flatMap(g=>g.items).some(i=>i.href==="/agenda")).toBe(false);
});

it("ordena favoritos separadamente sem perder o submenu ao desafixar",()=>{
  const saved = orderNavGroups(groups,[CUSTOM_MENU,"@grupo:Vendas","/pipeline","/contacts"]);
  expect(workspaceMenu(saved,["/contacts","/pipeline"],true).pinned.map(i=>i.href)).toEqual(["/contacts","/pipeline"]);
  expect(workspaceMenu(saved,["/contacts"],true).sections[0]?.label).toBe("Vendas");
});

it("separa novos módulos de negócios sem renomear grupos escolhidos pela equipe", () => {
  const active = appNavGroups({role:"owner",gym:true,clinic:true,agency:true,projects:true});
  const saved = orderNavGroups(active,[CUSTOM_MENU,"@grupo:Gestão",
    ...active.flatMap(g=>g.items).map(i=>i.href).filter(path=>!["/academias","/clinicas","/agencias"].includes(path))]);
  const { sections } = workspaceMenu(saved,[],true);
  expect(sections.map(s=>s.label)).toEqual(["Gestão","Negócios"]);
  expect(sections[1]?.items.map(i=>i.href).sort()).toEqual(["/academias","/agencias","/clinicas"]);
});
