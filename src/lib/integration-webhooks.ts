export const integrationEvents = ["contact.created", "lead.stage_changed", "proposal.accepted"] as const;

export const eventLabels: Record<(typeof integrationEvents)[number], string> = {
  "contact.created": "Contato criado",
  "lead.stage_changed": "Etapa da negociação alterada",
  "proposal.accepted": "Proposta aceita",
};
