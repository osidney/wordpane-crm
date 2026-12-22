export const triggers = {
  project: "Projeto criado",
  campaign: "Campanha criada",
  manual: "Uso manual",
  lead: "Entrada de lead na etapa",
  proposal: "Proposta publicada",
  form: "Resposta de formulário com negociação",
  charge: "Cobrança vencida",
  contract: "Contrato aceito",
  service: "Serviço ativado",
  renewal: "Contrato a 30 dias do término",
  booking: "Após reunião agendada",
  request: "Solicitação no portal",
  prospect: "Empresa encontrada na prospecção",
  message: "Mensagem recebida na conversa",
  email: "E-mail recebido",
};
export type Trigger = keyof typeof triggers;
export const presets = [
  {
    title: "Implantar site",
    due: 15,
    steps: [
      "Solicitar informações e identidade visual",
      "Configurar hospedagem e domínio",
      "Desenvolver layout",
      "Solicitar aprovação",
      "Implementar ajustes",
      "Publicar e testar",
      "Treinar o cliente",
    ],
  },
  {
    title: "Acompanhar proposta",
    due: 3,
    steps: [
      "Confirmar recebimento",
      "Esclarecer dúvidas",
      "Definir próximo passo",
    ],
  },
  {
    title: "Preparar renovação",
    due: 7,
    steps: [
      "Revisar escopo e prazos",
      "Validar condições",
      "Apresentar ao cliente",
    ],
  },
  {
    title: "Pós-reunião",
    due: 1,
    steps: [
      "Registrar decisões",
      "Distribuir próximas ações",
      "Confirmar prazos",
    ],
  },
];
