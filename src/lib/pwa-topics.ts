export const topics = ["inbox", "leads", "tasks", "calendar", "sla"] as const;
export type Topic = typeof topics[number];
export const topicLabels = {
  inbox: "Mensagens diretas",
  leads: "Novos leads no funil",
  tasks: "Lembretes de tarefas",
  calendar: "Reuniões e lembretes",
  sla: "SLA vencido",
};
export const topicModule = {
  inbox: "inbox",
  leads: "pipeline",
  tasks: "tasks",
  calendar: "calendar",
  sla: "inbox",
} as const;
