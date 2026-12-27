import { describe, it, expect } from "vitest";
import { workflowSchema } from "@/lib/label-workflows";
const lab = "e5923598-214a-4c02-947d-3c6f373c3c8e";
const base = {
  event: "message",
  name: "Interesse",
  terms: ["quero"],
  add: lab,
};
describe("Fluxos condicionais de etiquetas", () => {
  it("combina ações em um evento", () => {
    expect(
      workflowSchema.safeParse({
        ...base,
        assign: "m1",
        task: { title: "Ligar", hours: 4, member: "m1", priority: 2 },
      }).success,
    ).toBe(true);
  });
  it.each([
    { remove: lab },
    { add: undefined },
    { move: "s1" },
    { require: lab, exclude: lab },
    { event: "stage" },
    { event: "added", terms: [] },
    { event: "removed", terms: [], sourceLabel: lab },
    { url: "https://example.test" },
    { task: { title: "Teste", member: "m1", hours: 1000, priority: 4 } },
  ])("recusa regra inconsistente %j", (input) => {
    expect(workflowSchema.safeParse({ ...base, ...input }).success).toBe(false);
  });
  it("exige destino diferente no funil", () => {
    const cfg = { ...base, event: "stage", sourceStage: "s1", terms: [] };
    expect(workflowSchema.safeParse({ ...cfg, move: "s2" }).success).toBe(true);
    expect(workflowSchema.safeParse({ ...cfg, move: "s1" }).success).toBe(
      false,
    );
  });
});
