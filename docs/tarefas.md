# Tarefas no WordPane CRM

## Planejamento diário

Em Tarefas, escolha a lista e a visualização. Cada integrante guarda no servidor a última visualização de cada lista e de Todas as listas. As colunas intermediárias e a posição dos cartões no Kanban são pessoais. As datas, prioridades, marcações de favorito e fixação, responsáveis e conclusão pertencem à tarefa compartilhada. Mover para Concluídas altera a tarefa e a retira de Todas as tarefas. Use Concluídas para consultar o histórico.

- Lista mantém as subtarefas junto da principal. Use Organizar para salvar combinações de filtros, ordenar, agrupar e atribuir listas a pastas pessoais.
- Kanban permite editar colunas, mover cartões por arraste ou controles e usar uma coluna por vez em telas pequenas.
- Linha do tempo ajuda a comparar períodos e prazos. O calendário distribui as entregas por data.
- Matriz cruza urgência com prioridade. Revise os prazos ao mover um item.
- Equipe respeita a visibilidade do integrante. Produtividade usa as tarefas disponíveis e as estimativas preenchidas. O alerta de 8 horas é uma referência, sem consulta à jornada contratual.
- Selecionar reúne alterações em lote. Confira o retorno das operações individuais, pois uma pode falhar mesmo que as demais tenham sido gravadas.

### Encontrar tarefas de uma seção

Escolha a lista antes de procurar a seção. Cada lista e a visão Todas as listas têm quadros pessoais independentes. Digite parte do nome da seção na busca, mesmo sem acentos, ou use **Todas as seções** para selecionar uma coluna específica. **Sem seção** mostra apenas tarefas sem coluna atribuída. Os compromissos externos continuam na origem.

O filtro de seção vale nas cinco visualizações e pode ser salvo em **Organizar**. Na Lista, o menu de ações permite mover uma tarefa e a opção **Agrupar por → Seção do Kanban** exibe os grupos na ordem do quadro. Ao filtrar pela seção de uma subtarefa, a principal pode aparecer como contexto.

O botão **+** da coluna cria uma tarefa naquela seção. Com uma seção selecionada na barra, **Nova tarefa** e **Planejar** também usam essa seção se a tarefa pertencer ao quadro escolhido. Renomear uma coluna mantém os filtros salvos. Remover a coluna deixa as tarefas em **Sem seção**.

## Criação e execução

Em Planejar, digite “Ligar para o Rafael amanhã às 14h, prioridade alta, lembrar 30 minutos antes”. Preparar tarefa interpreta a frase localmente. Confira título, data e contato antes de criar. Uma data sem horário usa 9h no fuso da agenda. A extração com IA e a transcrição usam os provedores configurados, sujeitos a permissões e consumo. O simulador local bloqueia essas chamadas. As sugestões precisam de revisão.

Na ficha, use etiquetas, estimativa, lembretes e dependências. O modo Pomodoro contabiliza até 25 minutos por sessão. Encerre o registro manualmente. A entrega de notificações no dispositivo depende das permissões e configuração de push.

## Modelos e integrações

Use um modelo manualmente ou configure uma regra para novos eventos. O processamento verifica regras ativas a cada minuto e registra o evento tratado por regra. A ativação é explícita. Duas regras diferentes para o mesmo evento podem criar tarefas distintas. A reunião usa a hora de término prevista, sem comprovar comparecimento.

O catálogo inclui projetos, campanhas, entrada em etapa, propostas publicadas, formulários com negociação, cobranças vencidas, contratos aceitos ou próximos do término, serviços ativados, reuniões, solicitações no portal, empresas prospectadas, mensagens e e-mails recebidos. O acompanhamento de projeto no portal requer compartilhamento explícito. Revise o conteúdo destinado ao cliente antes de liberar.

## Verificação local

Com o simulador de demonstração de um integrante em 127.0.0.1:3220, execute `node --env-file=.env.local-test scripts/local/testar-tarefas.mjs`. Use TASK_SCREEN_DIR para escolher a pasta das capturas. O teste restaura as preferências se a revisão ainda for a última gravada por ele.
