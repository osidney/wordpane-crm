export const integrationEvents = ["contact.created", "lead.stage_changed", "proposal.accepted", "agent.replied", "agent.stage_changed"] as const;

export const eventLabels: Record<(typeof integrationEvents)[number], string> = {
  "agent.replied": "IA enviou uma resposta",
  "agent.stage_changed": "IA moveu uma negociação",
  "contact.created": "Contato criado",
  "lead.stage_changed": "Etapa da negociação alterada",
  "proposal.accepted": "Proposta aceita",
};
