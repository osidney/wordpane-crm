import { z } from "zod";
import { actions } from "./management";
export const areas = {
  service: {
    name: "Atendimento e vendas",
    url: "/agent",
    actions: {
      reply: "Responder",
      booking: "Agendar",
      billing: "Cobrança",
      offer: "Oferecer",
      discount: "Desconto",
      qualify: "Qualificar",
      task: "Criar tarefa",
      stage: "Mover etapa",
      followup: "Programar retorno",
    },
  },
  prospecting: {
    name: "Prospecção",
    url: "/prospeccao?aba=buscar",
    actions: { research: "Pesquisar empresas", send: "Abordar no WhatsApp" },
  },
  management: { name: "Gestores", url: "/agent/gestao", actions },
  followup: {
    name: "Follow-up",
    url: "/follow-up",
    actions: { send: "Enviar retorno" },
  },
  marketing: {
    name: "Fila editorial",
    url: "/redes-sociais",
    actions: { generate: "Gerar rascunho", publish: "Enviar para publicação" },
  },
};
export type Area = keyof typeof areas;
export const modes = {
  inherit: "Seguir o módulo",
  off: "Desligado",
  observe: "Observador",
  consult: "Consultor",
  copilot: "Copiloto",
  auto: "Autônomo",
  manager: "Gestor",
};
export const descriptions = {
  inherit: "Mantém as regras atuais do módulo, sem limites adicionais.",
  off: "Bloqueia a execução automática desta área.",
  observe: "Registra as tentativas sem executar.",
  consult: "Registra sugestões para análise, sem executar.",
  copilot: "Encaminha a decisão para revisão humana no módulo.",
  auto: "Permite apenas as ações marcadas que o módulo já autoriza.",
  manager:
    "Permite aos gestores coordenar ações internas dentro das políticas de cada setor.",
};
const ids = z.array(z.string().trim().min(1).max(200)).max(200);
export const policy = z
  .object({
    mode: z.enum([
      "inherit",
      "off",
      "observe",
      "consult",
      "copilot",
      "auto",
      "manager",
    ]),
    goal: z.string().trim().max(300),
    actions: ids,
    agents: ids,
    channels: ids,
    limit: z.number().int().min(1).max(10000),
    from: z.number().int().min(0).max(23),
    until: z.number().int().min(1).max(24),
  })
  .strict();
export type Policy = z.infer<typeof policy>;
export const initial: Policy = {
  mode: "inherit",
  goal: "",
  actions: [],
  agents: [],
  channels: [],
  limit: 10,
  from: 0,
  until: 24,
};
export const update = z
  .object({
    revision: z.number().int().nonnegative(),
    area: z.enum([
      "service",
      "management",
      "prospecting",
      "followup",
      "marketing",
    ]),
    value: policy,
  })
  .strict()
  .refine(
    ({ area, value: v }) =>
      v.from < v.until &&
      (v.mode !== "manager" || area === "management") &&
      v.actions.every((a) => Object.hasOwn(areas[area].actions, a)) &&
      (!["auto", "manager"].includes(v.mode) ||
        (!!v.goal && v.actions.length > 0)),
  );
export function denial(
  paused: boolean,
  p: Policy | undefined,
  x: { agent: string; channel: string; action: string },
  hour: number,
  count: number,
) {
  if (paused) return "Autonomia pausada pela empresa.";
  if (!p || p.mode === "inherit") return "";
  if (!["manager", "auto"].includes(p.mode)) return descriptions[p.mode];
  if (!p.actions.includes(x.action)) return "Ação fora do escopo permitido.";
  if (p.agents.length && !p.agents.includes(x.agent))
    return "Especialista fora do escopo permitido.";
  if (p.channels.length && !p.channels.includes(x.channel))
    return "Canal ou setor fora do escopo permitido.";
  if (hour < p.from || hour >= p.until) return "Fora do horário autorizado.";
  if (count >= p.limit) return "Limite diário da área atingido.";
  return "";
}
