export type HelpStep = readonly [target: string, text: string];
export type HelpTopic = {
  href: string;
  label: string;
  keywords: string;
  steps: HelpStep[];
};

function topic(
  href: string,
  label: string,
  keywords: string,
  ...steps: HelpStep[]
): HelpTopic {
  return { href, label, keywords, steps };
}

// Destinos e instruções são fixos. A IA só pode recomendar um tema conhecido.
export const topics = [
  topic(
    "/meu-dia",
    "Organizar meu dia",
    "pendências hoje compromissos priorizar",
    ["Hoje", "Escolha o período para planejar seus próximos dias."],
    [
      "Minhas pendências",
      "Comece pelas suas pendências. Os cartões levam aos itens de trabalho.",
    ],
  ),
  topic(
    "/inbox",
    "Atender pela caixa de entrada",
    "mensagens conversa responder nota interna portal cliente convite filas atendimento assinatura assinar respostas silenciar som fixar grupo pausar adiar",
    [
      "Aguardando",
      "Localize as conversas que precisam de resposta. Grupos também aparecem em Todas quando a conta permite conversas em grupo.",
    ],
    [
      "Buscar conversa",
      "Busque o contato pelo nome. Na conversa, use Nota interna para compartilhar contexto apenas com a equipe.",
    ],
    [
      "Nova conversa",
      "Para iniciar outro atendimento, escolha a conta e o contato. Confira o destinatário antes de enviar.",
    ],
    [
      "Assinatura das respostas",
      "Para assinar, abra uma conversa, clique na caneta ao lado das ferramentas de resposta e escolha um modelo ou crie uma assinatura pessoal em Nova assinatura. Aplicar assinatura guarda a escolha só para você nessa conversa. Para desfazer, use Seguir padrão ou Sem assinatura.",
    ],
    [
      "Portal do cliente",
      "No WhatsApp individual, abra os detalhes e escolha Integrações. Confira o e-mail do contato e revise o perfil de acesso antes de convidar. Se o portal não aparecer, verifique o módulo e as permissões com o proprietário.",
    ],
    [
      "Concluir",
      "Conclua o atendimento pelo cabeçalho ou pelos detalhes. Use o ícone de volume no cabeçalho da conversa para silenciar apenas aquele atendimento.",
    ],
  ),
  topic(
    "/contacts",
    "Cadastrar ou importar contatos",
    "importar planilha csv telefone cliente cadastro",
    [
      "Novo contato",
      "Para cadastrar individualmente, informe nome e WhatsApp.",
    ],
    [
      "Importar",
      "Para uma lista, confira os campos e os registros antes de confirmar a importação.",
    ],
  ),
  topic(
    "/pipeline",
    "Organizar o funil de vendas",
    "negociação negociações lead etapa kanban",
    [
      "Funil de vendas",
      "Escolha o funil para ver os indicadores. Os filtros abaixo alteram o quadro.",
    ],
    [
      "Atrasadas",
      "Filtre as ações atrasadas. Abra a negociação para conferir responsável e próximo prazo.",
    ],
    [
      "Etapas|Ações",
      "Use Etapas, ou Ações em telas pequenas, para revisar a ordem do funil.",
    ],
  ),
  topic(
    "/agenda",
    "Organizar horários e reuniões",
    "agendar marcação calendário agendamento disponibilidade",
    [
      "Horários",
      "Confira a disponibilidade e o fuso horário antes de oferecer horários aos clientes.",
    ],
    [
      "Bloquear horário",
      "Use os bloqueios para reservar períodos indisponíveis.",
    ],
    [
      "Gerenciar reuniões",
      "Confira os compromissos cadastrados e seus detalhes.",
    ],
  ),
  topic(
    "/tarefas",
    "Planejar tarefas",
    "tarefa subtarefa prazo pendente matriz prioridade urgente kanban cronômetro",
    [
      "Todas as tarefas",
      "Veja as pendências. As concluídas têm uma lista própria.",
    ],
    [
      "Nova tarefa",
      "Defina o título, a lista e o prazo. Revise os dados antes de salvar.",
    ],
    [
      "Matriz",
      "A prioridade média ou alta indica importância. O prazo até hoje indica urgência. Para mudar o quadrante, edite a prioridade ou o prazo da tarefa.",
    ],
  ),
  topic(
    "/propostas",
    "Preparar propostas",
    "orçamento proposta serviços catálogo",
    ["Catálogo", "Confira os serviços que podem entrar na proposta."],
    [
      "Nova proposta",
      "Escolha o contato, os itens e as condições. Revise antes de compartilhar.",
    ],
  ),
  topic(
    "/recorrencias",
    "Consultar o financeiro",
    "pix fatura pagamento cobrança assinatura asaas",
    ["Cobranças", "Confira o status e o vencimento de cada cobrança."],
    [
      "Assinaturas",
      "Consulte os pagamentos recorrentes separadamente das cobranças avulsas.",
    ],
  ),
  topic(
    "/results",
    "Acompanhar resultados",
    "relatório indicadores vendas sla desempenho métricas",
    ["30 dias", "Escolha o período de análise e confira o fuso horário."],
    [
      "Vendas",
      "Selecione o relatório e confira os filtros antes de comparar os números.",
    ],
  ),
  topic(
    "/settings",
    "Revisar configurações",
    "configurar módulos marca personalização",
    ["Visão geral", "Confira o que falta configurar na empresa."],
    [
      "Gerenciar módulos",
      "Consulte os módulos disponíveis. Alterar uma ativação pode afetar toda a equipe.",
    ],
  ),
  topic(
    "/settings/company",
    "Cadastrar a empresa",
    "empresa comercial razão social cnpj",
    ["Empresa", "Confira a identificação da empresa."],
    ["CNPJ", "Revise o documento e os dados comerciais antes de salvar."],
  ),
  topic(
    "/settings/team",
    "Convidar a equipe",
    "convite usuário permissão funcionário adicionar equipe sessão sessões atividade",
    ["Equipe", "Confira quem já tem acesso ao CRM."],
    [
      "Adicionar à equipe",
      "Confira o e-mail e conceda somente as permissões necessárias para o trabalho. O proprietário pode abrir os detalhes de um membro para revisar suas sessões e alterações recentes.",
    ],
  ),
  topic(
    "/settings/channels",
    "Conectar o WhatsApp",
    "whatsapp uazapi número conexão canais conectar",
    ["Status", "Na área de canais, confira as contas que já foram conectadas."],
    [
      "WhatsApp",
      "Escolha WhatsApp para a integração oficial ou WhatsApp Uazapi para essa modalidade. Siga o assistente da conta e volte ao status para conferir a conexão.",
    ],
  ),
  topic(
    "/agent",
    "Configurar agentes de IA",
    "robô agente agentes inteligência artificial assistente elo responde laboratório pausada",
    [
      "Biblioteca de agentes",
      "Escolha um modelo de agente e personalize as instruções da equipe.",
    ],
    ["Canais e regras", "Revise em quais canais o agente poderá responder."],
    [
      "Testar no laboratório",
      "Simule conversas e transferências antes de usar o atendimento automático.",
    ],
  ),
  topic(
    "/campanhas",
    "Preparar uma campanha",
    "campanha disparo autorização público",
    [
      "Públicos",
      "Revise os destinatários e as autorizações para receber campanhas.",
    ],
    [
      "Nova campanha",
      "Configure conexão, público e mensagem. Revise o envio antes de confirmar.",
    ],
  ),
  topic(
    "/formularios",
    "Captar leads por formulário",
    "formulário site webhook respostas",
    ["Novo formulário", "Defina os campos e o destino dos leads."],
    ["Respostas", "Consulte os envios e confira se há vínculos para revisar."],
  ),
  topic(
    "/prospeccao",
    "Pesquisar empresas",
    "prospecção prospectar listagem pesquisa",
    ["Buscar empresas", "Escolha o segmento e a localização para a pesquisa."],
    ["Empresas", "Revise as fichas disponíveis antes de preparar abordagens."],
  ),
  topic(
    "/redes-sociais",
    "Gerenciar redes sociais",
    "publicações instagram publicar post agendar imagem imagens modelo arte openai openrouter calendário biblioteca fila editorial agendada rascunho",
    [
      "Criar conteúdo",
      "Escolha as contas e prepare o post. No Instagram, confira as regras de comentários disponíveis.",
    ],
    [
      "Marca e modelos",
      "Para gerar imagens, abra Criar conteúdo e escolha Marca e modelos na área de mídia. Defina a conexão e o modelo de imagem. Para variar uma arte, use Criar arte com IA e escolha o modelo desta arte.",
    ],
    [
      "Automações",
      "Para responder comentários do Instagram, abra Automações, selecione a publicação e configure palavras-chave e resposta. Confira a prévia antes de ativar.",
    ],
    [
      "Calendário",
      "Acompanhe as datas, a situação de cada publicação e as conversões vinculadas.",
    ],
    ["Mais", "Consulte interações, aprovações, equipe editorial e desempenho."],
  ),
  topic(
    "/automacoes-instagram",
    "Automatizar comentários do Instagram",
    "instagram direct reels comentários",
    [
      "Automações",
      "Confira a conta, a publicação e as palavras que acionam a regra.",
    ],
    [
      "Comentários",
      "Consulte as respostas públicas e o histórico da publicação.",
    ],
  ),
  topic(
    "/emails",
    "Consultar e-mails",
    "caixa email correio eletrônico",
    ["Conta de e-mail", "Confira qual conta está selecionada."],
    [
      "Entrada",
      "Veja os recebidos. Para conferir mensagens já encaminhadas, abra Enviados.",
    ],
  ),
  topic(
    "/settings/branding",
    "Personalizar a marca e os logins",
    "logo marca favicon login identidade cor cores lateral menu portal imagem empresa",
    ["Identidade", "Confira o logotipo, o ícone da instalação e a identidade que será usada nos acessos."],
    ["Cores e menu lateral", "Em Aparência, abra Cores e menu para personalizar o menu lateral, os destaques de IA e os balões das conversas. Confira a prévia antes de salvar para todos."],
    ["Login do CRM", "Em Marca, revise separadamente o acesso da equipe e o do portal. Apenas o proprietário pode alterar a identidade da empresa."],
  ),
  topic(
    "/settings/appearance",
    "Configurar a assinatura da equipe",
    "assinatura assinaturas assinar padrão atendente nome conversas tema fontes som áudio silenciar",
    [
      "Assinaturas",
      "Em Aparência, abra Assinaturas. Se a aba não aparecer, peça a um gestor para configurar o padrão.",
    ],
    [
      "Salvar padrão",
      "Use Nova assinatura para criar um modelo da equipe com nome, empresa e texto livre. Selecione um modelo ou Sem assinatura e salve o padrão. A escolha individual de cada atendente continua valendo nas conversas em que foi definida.",
    ],
    [
      "Sons e avisos",
      "Para ajustar alertas de atendimento, abra Sons e avisos. Para silenciar o chat rapidamente, use a opção Som do chat no menu lateral.",
    ],
  ),
  topic(
    "/settings/zernio",
    "Conectar contas pela Zernio",
    "chave zernio instagram facebook integração cadastrar contas perfis webhook",
    [
      "Zernio",
      "Confira se já existe uma chave da empresa. Reutilize a conexão para consultar os perfis vinculados.",
    ],
    [
      "Contas",
      "Selecione o perfil certo e confira a conexão. Se faltar um perfil, confira na Zernio se ele pertence à conta da chave selecionada.",
    ],
  ),
  topic(
    "/settings/modules",
    "Encontrar módulos do CRM",
    "ativar desativar disponíveis módulos permissões personalizar menu submenus favoritos separadores",
    [
      "Organizar menu",
      "Abra Buscar módulo na barra lateral e escolha Organizar menu. Renomeie os grupos ou clique em Novo menu. Arraste os módulos ou escolha o destino na lista. Use a estrela para fixar no topo e o botão de separação para dividir os itens. Clique em Salvar menu.",
    ],
    [
      "Buscar módulo",
      "Pesquise pelo nome e confira as abas Ativos e Disponíveis.",
    ],
    [
      "Gerenciar",
      "Confira as opções do módulo. Se ele estiver ativo e o menu não aparecer, peça ao gestor para conferir as permissões do seu usuário.",
    ],
  ),
  topic(
    "/marketing",
    "Analisar tráfego pago",
    "ads marketing anúncios campanhas roas investimento custos conversões seo",
    [
      "Contas conectadas",
      "Confira a plataforma e a conta de anúncios antes de comparar resultados.",
    ],
    [
      "Anúncios",
      "Abra Tráfego pago, escolha período e moeda. Compare investimento, leads e vendas com os mesmos filtros.",
    ],
    [
      "Conversões",
      "Abra Retorno ou Eventos de conversão. Se não houver números, confira o período e a sincronização da conta.",
    ],
  ),
  topic(
    "/cursos",
    "Liberar cursos no portal",
    "cursos aulas aluno certificado treinamento trilhas vídeos",
    [
      "Cursos",
      "Abra o curso e confira as aulas, os vídeos e as condições de conclusão.",
    ],
    [
      "Acessos",
      "Confira a liberação para o cliente certo e o acesso dele ao portal. Para certificados, confira a conclusão das aulas obrigatórias.",
    ],
  ),
  topic(
    "/servicos",
    "Organizar serviços e planos",
    "serviço plano contratação portal catálogo",
    [
      "Serviços",
      "Confira o nome, o preço, a periodicidade e o que está incluído no serviço.",
    ],
    [
      "Planos",
      "Revise a disponibilidade no portal e o contrato vinculado antes de oferecer o plano ao cliente.",
    ],
  ),
  topic(
    "/contratos",
    "Acompanhar contratos",
    "contrato aceite assinatura assinar vigência portal",
    [
      "Contratos",
      "Localize o serviço e o cliente. Confira vigência, condições e versão do documento.",
    ],
    [
      "Assinatura",
      "Verifique o estado da assinatura antes de pedir novo aceite. O cliente precisa acessar o contrato com a conta vinculada.",
    ],
  ),
  topic(
    "/notas-fiscais",
    "Consultar notas de serviço",
    "nfse nota fiscal emissão impostos notaas certificado A1 DPS Emissor Nacional",
    [
      "Emissor Nacional",
      "O proprietário configura o A1 em Mais opções → Configuração fiscal. Comece em homologação. Confira os dados e autorize uma nota de teste antes de ativar a produção.",
    ],
    [
      "Notas fiscais",
      "Busque o cliente ou a cobrança e confira o provedor e a situação da nota.",
    ],
    [
      "Detalhes",
      "Em caso de recusa, confira o retorno do provedor, os dados fiscais e o serviço. Antes de repetir, verifique se já existe uma nota emitida.",
    ],
  ),
  topic(
    "/follow-up",
    "Acompanhar retornos comerciais",
    "follow up retorno cadência lembrete",
    [
      "Follow-up",
      "Confira os critérios de entrada e os contatos que devem participar da sequência.",
    ],
    [
      "Regras",
      "Revise o intervalo, o canal e as condições de parada antes de ativar qualquer envio.",
    ],
  ),
  topic(
    "/projetos",
    "Planejar entregas de projetos",
    "projeto etapas entregas horas custos",
    ["Projetos", "Localize o projeto e confira as etapas da entrega."],
    [
      "Tarefas",
      "Revise responsáveis e prazos das tarefas. Compare as horas registradas com os custos do projeto.",
    ],
  ),
  topic(
    "/onboarding",
    "Começar a usar o CRM",
    "guia início primeiros passos onboarding",
    [
      "Primeiros passos",
      "Siga a próxima etapa indicada. Retorne ao guia após configurar o canal ou agente.",
    ],
    [
      "Configurações",
      "O progresso do atendimento é independente da configuração da empresa e da equipe. Confira essa segunda lista em Configurações.",
    ],
  ),
  topic(
    "/inteligencia",
    "Consultar a operação",
    "inteligência metas perguntar indicadores análise",
    [
      "Perguntar ao CRM",
      "Use uma pergunta por vez e indique o período, por exemplo, Quanto vendemos esta semana?",
    ],
    [
      "Consultar",
      "Confira a resposta e abra o registro de origem. Para instruções de uso, escolha Como usar o CRM.",
    ],
  ),
];

export function availableTopics(items: readonly { href: string }[]) {
  return topics.filter((t) =>
    items.some(
      (i) =>
        i.href === t.href ||
        (i.href === "/settings" && t.href.startsWith("/settings/")),
    ),
  );
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export function searchTopics(question: string, options: HelpTopic[]) {
  const ignored = new Set([
    "para",
    "uma",
    "como",
    "meu",
    "minha",
    "por",
    "dos",
    "das",
    "que",
    "com",
    "pelo",
    "pela",
    "conectar",
    "configurar",
    "cadastrar",
    "criar",
    "adicionar",
    "organizar",
    "consultar",
    "preparar",
  ]);
  const words = new Set(
    normalize(question)
      .split(/[^a-z0-9]+/)
      .filter((w) => (w.length >= 3 || w === "ia") && !ignored.has(w)),
  );
  const results: { topic: HelpTopic; score: number }[] = [];
  for (const t of options) {
    const keys = normalize(t.label + " " + t.keywords).split(" ");
    let score = 0;
    for (const w of words) if (keys.includes(w)) score += w.length;
    if (
      t.href === "/settings/appearance" &&
      (words.has("assinatura") || words.has("assinaturas")) &&
      (words.has("equipe") || words.has("padrao"))
    )
      score += 10;
    if (
      t.href === "/contratos" &&
      (words.has("contrato") || words.has("contratos"))
    )
      score += 10;
    if (
      t.href === "/recorrencias" &&
      (words.has("recorrente") || words.has("pagamento"))
    )
      score += 10;
    if (score) results.push({ topic: t, score });
  }
  return results.sort((a, b) => b.score - a.score).map((item) => item.topic);
}
export function matchTopic(question: string, options: HelpTopic[]) {
  return searchTopics(question, options)[0];
}
export function isGuideQuestion(question: string) {
  return /^(como (eu |posso |faco |se )?(configur|crio|criar|uso|usar|ativ|desativ|assin|agend|public|envio|envi[ao]r|conect|cadastr|import|alter|mudo|encontr|funciona|adicion|silenci|gerar|gero|liber)|onde |preciso de ajuda|nao consigo|me ensina)/.test(
    normalize(question.trim()),
  );
}

export const commonIssues: Record<string, string> = {
  "/inbox":
    "Não aparece a opção de responder? Confira se você tem permissão de atendimento, se o canal está conectado e se a janela de resposta permite texto livre. Em uma nota interna, volte para Responder.",
  "/settings/channels":
    "Se não chegam mensagens, confira a última atividade da conta e o estado do webhook. Confirme o perfil e a conexão antes de tentar registrar o webhook novamente.",
  "/settings/appearance":
    "A assinatura ficou diferente do padrão? Na conversa, abra Assinatura das respostas e aplique Seguir padrão. Cada atendente mantém sua própria escolha.",
  "/agent":
    "Se o agente não responder, confira se a equipe foi publicada, se o canal está em atendimento automático, se a conversa está pausada e se o modelo está disponível. Simule no Laboratório.",
  "/tarefas":
    "Não encontrou uma tarefa? Remova os filtros de lista e de responsável, confira as compartilhadas e procure em Concluídas.",
  "/agenda":
    "Horário indisponível? Confira o fuso, a duração, os bloqueios, a antecedência mínima e conflitos com calendários conectados.",
  "/contacts":
    "Se o cadastro for recusado, confira o DDI e o DDD e revise o formato dos campos opcionais preenchidos. Procure o número antes de criar um novo contato.",
  "/pipeline":
    "Se o quadro parecer incompleto, verifique o funil selecionado e remova os filtros de responsável, prioridade e atraso. Os indicadores resumem o funil inteiro.",
  "/redes-sociais":
    "A publicação não saiu? Confira o destino, o horário, a autorização de publicação e a fila editorial. Em modo supervisionado, revise o rascunho na Biblioteca antes de publicar.",
  "/automacoes-instagram":
    "Confira a conta conectada, a publicação selecionada e a regra ativa. Teste a palavra-chave na prévia e verifique o webhook em Configurações.",
  "/recorrencias":
    "Se a cobrança ficou em preparação, consulte o histórico e o provedor antes de repetir a operação para evitar duplicidade.",
  "/emails":
    "Se a mensagem não aparecer, confira a conta, a pasta, os filtros e o estado de sincronização.",
  "/formularios":
    "O envio não chegou ao funil? Confira a origem da resposta, o mapeamento de campos e se há vínculos pendentes de revisão.",
  "/marketing":
    "Se o relatório estiver vazio, confira o intervalo, a moeda, a conta de anúncios e a última sincronização.",
};
