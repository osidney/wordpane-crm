# Aparência dos cards de tarefas

No simulador local, abra Tarefas com um membro da equipe. O roteiro automatizado em `scripts/e2e-aparencia-tarefas.mjs` usa o login local de demonstração e intercepta a gravação do quadro. Execute com LOCAL_ADMIN_EMAIL, LOCAL_ADMIN_PASSWORD e o caminho do Chrome em LOCAL_TEST_CHROME.

1. Em Organizar, verifique Padrão e a ausência do seletor de cor. Escolha Faixa lateral, depois Fundo suave. Confira os três níveis de prioridade e uma tarefa sem prioridade, em Lista e Kanban.
2. Troque para Etiqueta. Confira tarefas com duas etiquetas, somente uma etiqueta da Central e sem etiqueta. Só a primeira etiqueta visível deve definir o destaque.
3. Troque para Lista. Personalize a cor de uma lista, troque o modelo e volte à cor automática. As outras listas mantêm as cores originais. Limpar filtros deve preservar a aparência.
4. Confira a Matriz, a Linha do tempo e o Calendário sem destaques extras. Teste os temas claro e escuro e a tela estreita. Volte ao Padrão.
5. Para testar persistência sem interceptar a API, use o simulador e duas abas da mesma conta. Altere e recarregue a primeira, depois tente salvar uma alteração na aba antiga. Verifique que o conflito pede recarga e que outro usuário não herda a escolha. Restaure a configuração original.
