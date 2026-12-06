export const legalStages = {
  intake: "Novo atendimento", review: "Em triagem", consultation: "Consulta",
  engagement: "Em contratação", active: "Caso ativo", closed: "Encerrado", declined: "Não assumido",
} as const;
export const legalSources = {
  whatsapp: "WhatsApp", email: "E-mail", site: "Formulário do site", referral: "Indicação", phone: "Telefone", other: "Outro",
} as const;
export const legalRoles = { client: "Cliente", opposing: "Parte contrária", related: "Outra parte" } as const;
export const legalEvents = { consultation: "Consulta", hearing: "Audiência", deadline: "Prazo", followup: "Retorno" } as const;
export const legalEventStates = { pending: "A confirmar", confirmed: "Confirmado", done: "Concluído", cancelled: "Cancelado" } as const;
export const legalHref = (id: string) => "/advocacia?caso=" + encodeURIComponent(id);
