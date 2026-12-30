import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  journeyConfig,
  journeyDecision,
  journeyIssue,
  journeyPath,
  newJourney,
  taskDeadline,
} from "@/lib/email-marketing/journey";

describe("Fluxos de e-mail", () => {
  const tag = randomUUID(),
    follow = randomUUID(),
    url = "https://example.org/app";
  const valid = { ...newJourney(), tag, follow, templateId: "t1", subject: "Novidades", tracked: url };
  const choices = {
    labels: [
      { id: tag, name: "Interesse", writable: true },
      { id: follow, name: "Retorno", writable: true },
    ],
    templates: [{ id: "t1", name: "Novo modelo", links: [{ url, name: "Assinar" }] }],
    services: ["Projeto"],
    members: [],
    tasksEnabled: true,
  };
  it("exige etapas válidas ao ativar e nunca seleciona destino de outra empresa", () => {
    expect(journeyIssue(valid, choices)).toBeNull();
    for (const change of [
      { tag: randomUUID() },
      { follow: tag },
      { follow: randomUUID() },
      { templateId: "foreign" },
      { subject: " " },
      { tracked: "https://outro.example.org" },
      { assignee: "deal" },
      { assignee: "outro membro" },
      { service: "outro serviço" },
      { title: "" },
    ])
      expect(journeyIssue({ ...valid, ...change }, choices)).toBeTruthy();
    expect(journeyIssue(valid, { ...choices, tasksEnabled: false })).toBeTruthy();
    expect(journeyIssue({ ...valid, assignee: "deal", service: "Projeto" }, choices)).toBeNull();
  });
  it("rejeita horários fora dos limites e assuntos com quebras de linha", () => {
    expect(journeyConfig.safeParse(valid).success).toBe(true);
    for (const change of [
      { due: 1.5 },
      { delay: 0 },
      { subject: "Olá\nCco: teste" },
      { subject: "x".repeat(101) },
      { once: "false" },
      { tester: true },
    ]) {
      expect(journeyConfig.safeParse({ ...valid, ...change }).success).toBe(false);
    }
  });
  it("prioriza o descadastro e executa um único ramo", () => {
    expect(journeyPath(journeyDecision(false, true))).toEqual(["trigger", "send"]);
    expect(journeyPath(journeyDecision(true, true)).at(-1)).toBe("task");
    expect(journeyPath(journeyDecision(true, false)).at(-1)).toBe("tag");
  });
  it("preserva a data local e pula o fim de semana", () => {
    const friday = new Date("2026-01-09T21:29:00Z");
    expect(taskDeadline(friday, 0, "America/Sao_Paulo")).toBe("2026-01-10T02:59:00.000Z");
    expect(taskDeadline(friday, 1, "America/Sao_Paulo")).toBe("2026-01-12T21:00:00.000Z");
    expect(taskDeadline(friday, 3, "America/Manaus")).toBe("2026-01-14T22:00:00.000Z");
  });
});
