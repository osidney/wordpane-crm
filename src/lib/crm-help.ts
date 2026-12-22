export type HelpStep = readonly [target: string, text: string];
export type HelpTopic = { href: string; label: string; keywords: string; steps: HelpStep[] };

function topic(href: string, label: string, keywords: string, ...steps: HelpStep[]): HelpTopic {
  return { href, label, keywords, steps };
}

// Destinos e instruções são fixos. A IA só pode recomendar um tema conhecido.
export const topics = [
  topic("/meu-dia", "Organizar meu dia", "pendências hoje compromissos priorizar",
    ["Hoje", "Escolha o período para planejar seus próximos dias."],
    ["Minhas pendências", "Comece pelas suas pendências. Os cartões levam aos itens de trabalho."]),
  topic("/inbox", "Atender pela caixa de entrada", "mensagens conversa responder nota interna filas atendimento",
    ["Aguardando", "Localize as conversas que precisam de resposta. A fila de grupos fica separada."],
    ["Buscar conversa", "Busque o contato pelo nome. Na conversa, use Nota interna para compartilhar contexto apenas com a equipe."],
    ["Nova conversa", "Para iniciar outro atendimento, escolha a conta e o contato. Confira o destinatário antes de enviar."]),
  topic("/contacts", "Cadastrar ou importar contatos", "importar planilha csv telefone cliente cadastro",
    ["Novo contato", "Para cadastrar individualmente, informe nome e WhatsApp."],
    ["Importar", "Para uma lista, confira os campos e os registros antes de confirmar a importação."]),
  topic("/pipeline", "Organizar o funil de vendas", "negociação negociações lead etapa kanban",
    ["Funil de vendas", "Escolha o funil para ver os indicadores. Os filtros abaixo alteram o quadro."],
    ["Atrasadas", "Filtre as ações atrasadas. Abra a negociação para conferir responsável e próximo prazo."],
    ["Etapas|Ações", "Use Etapas, ou Ações em telas pequenas, para revisar a ordem do funil."]),
  topic("/agenda", "Organizar horários e reuniões", "agendar marcação calendário agendamento disponibilidade",
    ["Horários", "Confira a disponibilidade e o fuso horário antes de oferecer horários aos clientes."],
    ["Bloquear horário", "Use os bloqueios para reservar períodos indisponíveis."],
    ["Gerenciar reuniões", "Confira os compromissos cadastrados e seus detalhes."]),
  topic("/tarefas", "Planejar tarefas", "tarefa subtarefa prazo pendente",
    ["Todas as tarefas", "Veja as pendências. As concluídas têm uma lista própria."],
    ["Nova tarefa", "Defina o título, a lista e o prazo. Revise os dados antes de salvar."]),
  topic("/propostas", "Preparar propostas", "orçamento proposta serviços catálogo",
    ["Catálogo", "Confira os serviços que podem entrar na proposta."],
    ["Nova proposta", "Escolha o contato, os itens e as condições. Revise antes de compartilhar."]),
  topic("/recorrencias", "Consultar o financeiro", "pix fatura pagamento cobrança assinatura asaas",
    ["Cobranças", "Confira o status e o vencimento de cada cobrança."],
    ["Assinaturas", "Consulte os pagamentos recorrentes separadamente das cobranças avulsas."]),
  topic("/results", "Acompanhar resultados", "relatório indicadores vendas sla desempenho métricas",
    ["30 dias", "Escolha o período de análise e confira o fuso horário."],
    ["Vendas", "Selecione o relatório e confira os filtros antes de comparar os números."]),
  topic("/settings", "Revisar configurações", "configurar módulos marca personalização",
    ["Visão geral", "Confira o que falta configurar na empresa."],
    ["Gerenciar módulos", "Consulte os módulos disponíveis. Alterar uma ativação pode afetar toda a equipe."]),
  topic("/settings/company", "Cadastrar a empresa", "empresa comercial razão social cnpj",
    ["Empresa", "Confira a identificação da empresa."],
    ["CNPJ", "Revise o documento e os dados comerciais antes de salvar."]),
  topic("/settings/team", "Convidar a equipe", "convite usuário permissão funcionário adicionar equipe",
    ["Equipe", "Confira quem já tem acesso ao CRM."],
    ["Convidar", "Confira o e-mail e conceda somente as permissões necessárias para o trabalho."]),
  topic("/settings/channels", "Conectar o WhatsApp", "whatsapp uazapi número conexão canais conectar",
    ["Status", "Na área de canais, confira as contas que já foram conectadas."],
    ["WhatsApp", "Escolha WhatsApp para a integração oficial ou WhatsApp Uazapi para essa modalidade. Siga o assistente da conta e volte ao status para conferir a conexão."]),
  topic("/agent", "Configurar agentes de IA", "robô agente inteligência artificial assistente elo",
    ["Biblioteca de agentes", "Escolha um modelo de agente e personalize as instruções da equipe."],
    ["Canais e regras", "Revise em quais canais o agente poderá responder."],
    ["Testar no laboratório", "Simule conversas e transferências antes de usar o atendimento automático."]),
  topic("/campanhas", "Preparar uma campanha", "campanha disparo autorização público",
    ["Públicos", "Revise os destinatários e as autorizações para receber campanhas."],
    ["Nova campanha", "Configure conexão, público e mensagem. Revise o envio antes de confirmar."]),
  topic("/formularios", "Captar leads por formulário", "formulário site webhook respostas",
    ["Novo formulário", "Defina os campos e o destino dos leads."],
    ["Respostas", "Consulte os envios e confira se há vínculos para revisar."]),
  topic("/prospeccao", "Pesquisar empresas", "prospecção prospectar listagem pesquisa",
    ["Buscar empresas", "Escolha o segmento e a localização para a pesquisa."],
    ["Empresas", "Revise as fichas disponíveis antes de preparar abordagens."]),
  topic("/automacoes-instagram", "Automatizar comentários do Instagram", "instagram direct reels comentários",
    ["Automações", "Confira a conta, a publicação e as palavras que acionam a regra."],
    ["Comentários", "Consulte as respostas públicas e o histórico da publicação."]),
  topic("/emails", "Consultar e-mails", "caixa email correio eletrônico",
    ["Conta de e-mail", "Confira qual conta está selecionada."],
    ["Entrada", "Veja os recebidos. Para conferir mensagens já encaminhadas, abra Enviados."]),
];

export function availableTopics(items: readonly { href: string }[]) {
  return topics.filter(t => items.some(i => i.href === t.href || (i.href === "/settings" && t.href.startsWith("/settings/"))));
}

const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function matchTopic(question: string, options: HelpTopic[]) {
  const ignored = new Set(["para", "uma", "como", "meu", "minha", "por", "dos", "das", "que", "com", "pelo", "pela", "conectar", "configurar", "cadastrar", "criar", "adicionar", "organizar", "consultar", "preparar"]);
  const words = new Set(normalize(question).split(/[^a-z0-9]+/).filter(w => (w.length >= 3 || w === "ia") && !ignored.has(w)));
  let best = 0;
  let result: HelpTopic | undefined;
  for (const t of options) {
    const keys = normalize(t.label + " " + t.keywords).split(" ");
    let score = 0;
    for (const w of words) if (keys.includes(w)) score += w.length;
    if (score > best) { best = score; result = t; }
  }
  return result;
}
