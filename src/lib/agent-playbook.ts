import { z } from "zod";

export const agentPlaybookSections = [
  { key: "support", title: "Atendimento", description: "Defina como diagnosticar pedidos de suporte e quando encaminhar à equipe.", example: "Confirme o serviço e o sintoma. Se houver suspeita de falha generalizada, encaminhe à equipe com um resumo." },
  { key: "prospecting", title: "Prospecção", description: "Defina o perfil de cliente ideal e as perguntas de qualificação.", example: "Identifique o objetivo, o cenário atual e o prazo. Faça uma pergunta por vez e registre apenas informações confirmadas." },
  { key: "sales", title: "Vendas", description: "Oriente recomendações, tratamento de objeções e próximos passos.", example: "Sugira soluções do catálogo adequadas ao objetivo. Confirme preço, prazo e condições na base da empresa. Encaminhe descontos e exceções para aprovação." },
  { key: "integrations", title: "Uso das integrações", description: "Oriente quando usar recursos conectados e o que fazer quando um dado estiver indisponível.", example: "Consulte os recursos autorizados antes de confirmar um agendamento ou pagamento. Se a consulta falhar, informe que vai verificar com a equipe." },
] as const;

const field = z.string().trim().max(2200).optional();
export const agentPlaybookSchema = z.object({ support: field, prospecting: field, sales: field, integrations: field, catalog: z.boolean().optional() }).strict();
export type AgentPlaybook = z.infer<typeof agentPlaybookSchema>;

export function agentInstructions(instructions: string | null, playbook?: AgentPlaybook | null) {
  const sections = agentPlaybookSections.flatMap(({ key, title }) => {
    const text = playbook?.[key]?.trim();
    return text ? [title + "\n" + text] : [];
  });
  if (!sections.length) return instructions;
  return [instructions, "Orientações por tipo de atendimento\n" + sections.join("\n\n")].filter(Boolean).join("\n\n");
}
