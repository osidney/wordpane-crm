import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  clearNewTask, loadNewTask, newTaskKey, storeNewTask, type NewTaskDraft,
} from "@/components/tasks/new-task-draft";

const draft: NewTaskDraft = {
  title: "Retornar ao cliente",
  description: { text: "Ligar amanhã", html: "<p><strong>Ligar</strong> amanhã</p>" },
  listId: "l", assignee: "m", people: ["p"], additional: ["a"],
  due: "2026-12-25T13:00", reminder: "15", custom: false,
  frequency: "weekdays", interval: 7, leadDays: 1, weekdays: [1,4],
  planning: {
    priority: 2, pinned: true, favorite: false, tags: [{name:"Importante",color:"#007d3b"}],
    start: "", estimateMinutes: 60, dependencyIds:["outro"], reminders:[30],
  },
  links: [{kind:"contact",id:"c",label:"Cliente"}], fileCount: 2, requestId: crypto.randomUUID(),
};
const key = newTaskKey("m", null);
beforeEach(() => {
  const memory = new Map<string,string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => memory.set(k, v),
    removeItem: (k: string) => memory.delete(k),
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

it("preserva o texto rico, a programação e os vínculos sem armazenar anexos ou URLs", () => {
  const extra = {...draft, files:[{name:"confidencial.pdf",bytes:"conteúdo"}],
    links:draft.links.map(l=>({...l,href:"https://exemplo.invalid/token"}))};
  expect(storeNewTask(key, extra)).toBe(true);
  expect(loadNewTask(key)).toEqual(draft);
  expect(sessionStorage.getItem(key)).not.toMatch(/confidencial|conteúdo|exemplo\.invalid/);
});
it("separa pessoas e registros de origem, e apaga apenas o rascunho solicitado", () => {
  const origin = newTaskKey("m", {link:{kind:"lead",id:"1"},title:"Lead"});
  expect(storeNewTask(origin,draft)).toBe(true);
  expect(storeNewTask(key,draft)).toBe(true);
  clearNewTask(key);
  expect(loadNewTask(key)).toBeNull();
  expect(loadNewTask(origin)).toEqual(draft);
  expect(loadNewTask(newTaskKey("m", {link:{kind:"contact",id:"1"},title:"Contato"}))).toBeNull();
  expect(loadNewTask(newTaskKey("outra", null))).toBeNull();
  expect(storeNewTask(newTaskKey("", null),draft)).toBe(false);
});
it("ignora conteúdo inválido ou incompatível sem bloquear a criação", () => {
  for (const item of ["{", "{}", JSON.stringify({...draft,links:[{kind:"url",id:"1",label:"x"}]})]) {
    sessionStorage.setItem(key,item);
    expect(loadNewTask(key)).toBeNull();
    expect(sessionStorage.getItem(key)).toBeNull();
  }
  vi.stubGlobal("sessionStorage", undefined);
  expect(storeNewTask(key,draft)).toBe(false);
  expect(loadNewTask(key)).toBeNull();
  expect(() => clearNewTask(key)).not.toThrow();
});
