import { expect, it } from "vitest";
import { appNavGroups, orderNavGroups } from "@/lib/nav";
import { pwaShortcuts } from "@/lib/pwa-shortcuts";

it("usa a ordem personalizada, sem restaurar módulos ausentes nos atalhos", () => {
  const defaults = appNavGroups({ role: "member" });
  const groups = orderNavGroups(defaults, ["/agenda", "/results", "/contacts", "/inbox", "/pipeline"]);
  const shortcuts = pwaShortcuts(groups);
  expect(shortcuts.map(item => item.href)).toEqual(["/results", "/contacts", "/inbox", "/pipeline"]);
  expect(shortcuts[2]!.badge).toBe(true);
});

it("não preenche o espaço com outros links quando há poucos itens visíveis", () => {
  const groups = appNavGroups({ role: "member" });
  expect(pwaShortcuts([groups[1]!])).toEqual(groups[1]!.items);
  expect(pwaShortcuts([])).toEqual([]);
});
