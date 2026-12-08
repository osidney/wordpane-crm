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

export const legalDocumentStates = {
  pending:"Pendente", received:"Recebido", correction:"Precisa corrigir", approved:"Aprovado",
} as const;
export const legalDeadlineSources = {
  djen:"DJEN", domicilio:"Domicílio Judicial Eletrônico", court:"Portal do tribunal", mail:"E-mail", other:"Outra fonte",
} as const;
export const legalChecklists = {
  basic:{label:"Documentos básicos",items:["Documento de identificação","Comprovante de endereço"]},
  labor:{label:"Trabalhista",items:["Carteira de trabalho","Contracheques","Termo de rescisão"]},
  family:{label:"Família",items:["Documento de identificação","Certidão relacionada ao caso","Comprovante de residência"]},
  contracts:{label:"Contratos",items:["Minuta ou contrato existente","Documentos das partes"]},
} as const;

export function normalizeProcessNumber(value: string) {
  return value.replace(/[.\-\s]/g,"");
}

export const legalStageTones = {
  intake:"neutral", review:"attention", consultation:"active", engagement:"attention",
  active:"active", closed:"neutral", declined:"neutral",
} as const;
