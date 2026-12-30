import { z } from "zod";
import { addDaysISO, dayIsoInTz, weekdayKeyOf, zonedWallClockToUtc } from "@/lib/time/slots";

export const journeyDelays = { 6: "6 horas", 24: "1 dia", 48: "2 dias", 72: "3 dias", 168: "7 dias" };
export const journeyDue = ["Hoje", "Em 1 dia útil", "Em 2 dias úteis", "Em 3 dias úteis"];
const label = z.union([z.uuid(), z.literal("")]);
export const journeyConfig = z
  .object({
    tag: label,
    once: z.boolean(),
    templateId: z.string().max(200),
    subject: z
      .string()
      .trim()
      .max(100)
      .regex(/^[^\r\n]*$/),
    delay: z.union([z.literal(6), z.literal(24), z.literal(48), z.literal(72), z.literal(168)]),
    tracked: z.string().max(2048),
    title: z.string().trim().max(150),
    assignee: z.string().min(1).max(200),
    service: z.string().trim().max(250),
    due: z.int().min(0).max(3),
    follow: label,
  })
  .strict();
export type JourneyConfig = z.infer<typeof journeyConfig>;
export function newJourney(): JourneyConfig {
  return {
    tag: "",
    once: true,
    templateId: "",
    subject: "",
    delay: 48,
    tracked: "",
    title: "Acompanhar interesse no e-mail",
    assignee: "contact",
    service: "",
    due: 1,
    follow: "",
  };
}
export type Choice = { id: string; name: string };
export type JourneyData = {
  labels: (Choice & { writable: boolean })[];
  members: Choice[];
  templates: (Choice & { links: { name: string; url: string }[] })[];
  services: string[];
  tasksEnabled: boolean;
  flows: (Choice & { config: JourneyConfig; active: boolean; version: number; revision: number })[];
  history: {
    id: string;
    journeyId: string;
    contact: string;
    state: string;
    summary: string;
    createdAt: string;
  }[];
};
export function journeyIssue(
  c: JourneyConfig,
  choices: Omit<JourneyData, "history" | "flows">,
): string | null {
  if (!choices.labels.some((l) => l.id === c.tag)) return "Escolha uma etiqueta de entrada disponível.";
  const template = choices.templates.find((t) => t.id === c.templateId);
  if (!template) return "Escolha um modelo de e-mail salvo na biblioteca.";
  if (!c.subject.trim()) return "Preencha o assunto do e-mail.";
  if (!template.links.length) return "Inclua no modelo um link válido para acompanhar os cliques.";
  if (c.tracked && !template.links.some((l) => l.url === c.tracked))
    return "Escolha um link disponível no modelo.";
  if (!choices.tasksEnabled) return "Ative o módulo Tarefas nas configurações.";
  if (!c.title.trim()) return "Preencha o título da tarefa.";
  if (c.assignee === "deal" && !c.service)
    return "Escolha o serviço da negociação para definir seu responsável.";
  if (!["deal", "contact"].includes(c.assignee) && !choices.members.some((m) => m.id === c.assignee))
    return "Escolha um responsável disponível.";
  if (c.service && !choices.services.includes(c.service))
    return "Escolha um serviço disponível ou use a opção sem vínculo.";
  if (!choices.labels.some((l) => l.id === c.follow && l.writable))
    return "Escolha uma etiqueta de acompanhamento disponível para automações.";
  if (c.follow === c.tag) return "Use etiquetas diferentes para entrada e acompanhamento.";
  return null;
}

export function taskDeadline(now: Date, days: number, zone: string) {
  let date = dayIsoInTz(now, zone);
  for (let n = 0; n < days;) {
    date = addDaysISO(date, 1);
    const weekday = weekdayKeyOf(date, zone);
    if (weekday !== "sun" && weekday !== "sat") n++;
  }
  const end = zonedWallClockToUtc(date, "18:00", zone)!;
  return (end > now ? end : zonedWallClockToUtc(date, "23:59", zone)!).toISOString();
}
export type JourneyScenario = "click" | "skip" | "unsubscribe";
export const journeyPath = (scenario: JourneyScenario) =>
  scenario === "unsubscribe"
    ? ["trigger", "send"]
    : ["trigger", "send", "wait", "condition", scenario === "click" ? "task" : "tag"];

export function journeyDecision(allowed: boolean, clicked: boolean): JourneyScenario {
  return !allowed ? "unsubscribe" : clicked ? "click" : "skip";
}
