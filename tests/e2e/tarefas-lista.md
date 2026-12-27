# Lista de tarefas

1. No CRM local, crie uma tarefa para amanhã, duas subtarefas para hoje em horários diferentes, outra para amanhã e uma sem prazo. Marque uma subtarefa como concluída.
2. Abra Todas as tarefas e confira que o contador e as linhas só incluem pendentes. A principal deve aparecer uma vez, no dia do primeiro prazo aberto. Confira a ordem das subtarefas, o progresso e o recolhimento do grupo.
3. Filtre por título da subtarefa. A principal deve permanecer como contexto, sem alterar a contagem. Confira o mesmo em Hoje, Próximos dias e Sem prazo. Confira as listas pessoais e os escopos de responsabilidade.
4. Marque uma subtarefa e confirme a redução do contador. Reabra em Concluídas e confira o retorno à lista. Com subtarefas abertas, a tentativa de concluir a principal deve ser recusada.
5. Confira que uma tarefa sem permissão de edição continua acessível para consulta e que a busca não mostra o nome de uma principal oculta. Teste os links de compromissos de outras origens em Hoje.
6. Teste em 320, 390, 850 e 1440 px. Abra os detalhes e retorne por Voltar às tarefas. Remova somente os dados de teste.

## Barra de filtros e seções

Use um integrante de demonstração e uma lista de teste. Mantenha uma segunda lista para conferir o isolamento do quadro.

1. Em Lista e Kanban, alterne Todas as tarefas, Hoje, os três períodos futuros e Concluídas. Alterne também a responsabilidade e uma lista com nome de 80 caracteres. Em 1280 e 1440 px, com zoom em 100% e 125%, confira a altura antes e depois de exibir Origem. A barra cabe em uma linha acima de 40 rem de largura útil. Em 320 e 390 px ela ocupa três linhas de duas colunas, com a pesquisa em largura total quando Origem está ausente. Verifique o foco pelo teclado e o nome completo nos seletores.
2. Na primeira lista, abra o Kanban. Crie a seção “Aprovação técnica” e tente repetir o nome sem acento. Confirme que é possível corrigir o nome e que a interface também reserva “Sem seção” e “Concluído”.
3. Use o botão de criar tarefa da coluna, salve e volte à mesma lista. Busque por “APROVACAO”. A tarefa aparece uma vez e os destinos vazios permanecem disponíveis. No celular, a coluna com resultado deve estar selecionada. Confira os contadores e o caso sem resultados.
4. Selecione a seção na barra, retire o texto da pesquisa e salve a combinação em Organizar. Crie outra tarefa pelo cabeçalho e duas por Planejar. Na visualização Lista, agrupe por seção. Mova uma tarefa pelo menu de ações. Ela deve sair da seleção. Volte ao Kanban, limpe a seleção de seção e confira a posição.
5. Arraste uma subtarefa para outra seção, retorne à Lista e filtre pela seção da subtarefa. A principal permanece como contexto, sem alterar o contador. Marque a subtarefa como concluída, confirme a seção anterior em Concluídas e reabra. Confira que ela voltou à coluna.
6. Renomeie e reordene a coluna. Reabra o filtro salvo e confira o novo nome. Selecione outra lista e confirme a ausência do filtro de seção anterior. Retorne à primeira e remova a seção. As tarefas ficam em Sem seção e o filtro salvo conserva os demais critérios.
7. Teste com um usuário somente leitura. A busca não deve liberar criação, alteração, conclusão nem arraste de tarefas. Simule uma revisão desatualizada ao mover e confira a mensagem de erro e a volta à última posição confirmada. Remova apenas o conteúdo de demonstração.
8. Ao selecionar Sem seção, confira que a contagem substitui o ícone de Organizar sem mover os outros botões. Alterne a responsabilidade e confirme que a Origem divide espaço com a busca, mantendo os quatro últimos filtros alinhados. O roteiro `scripts/e2e-aparencia-tarefas.mjs` verifica as posições na Lista e no Kanban.
9. Nos temas claro e escuro, passe o mouse sobre um título de duas linhas no Kanban e depois sobre o rodapé do mesmo cartão. O título e a borda devem manter o destaque da marca sem retângulo sobre o fundo. Confira o foco com Tab e a abertura com Enter.
