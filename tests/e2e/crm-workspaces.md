# Revisão local de tarefas e painéis do CRM

Use a instalação de demonstração e dados fictícios. Confira os temas claro e escuro no desktop e a visualização de celular.

1. Em Tarefas, inicie uma tarefa, escreva o título e cancele a seleção de um arquivo. Confirme que o diálogo mantém os dados. Salve sem anexo. Repita com um arquivo já escolhido e cancele a inclusão do segundo. O primeiro deve permanecer. Confira a edição e o fechamento pelo próprio diálogo. O roteiro automatizado está em [testar-anexos-tarefa.mjs](../../scripts/local/testar-anexos-tarefa.mjs).
2. Com uma conversa em espera há pelo menos 15 minutos, abra o sino. Verifique o total de pendências, pesquise sem acentos e alterne entre Atendimento e Lembretes. Uma busca sem resultado deve permitir restaurar a lista. Feche por Escape e volte pelo teclado.
3. Em Campanhas, use campanhas simuladas com respostas e tentativas pendentes. Combine conexão, busca e situação. Abra o relatório em A conferir e valide a lista filtrada. Duplique como rascunho sem disparar. Confira se um perfil de consulta não consegue duplicar.
4. Em Cursos e treinamentos, filtre por título, categoria e estado. Limpe uma busca vazia e use Ver alunos. Confira a matrícula do curso escolhido e se alunos sem acesso vigente ficam fora da fila de acompanhamento.
5. Em Formulários, busque pelo nome do funil, filtre por rascunhos e abra os resultados. Confira o link de um publicado e o filtro de alterações não publicadas depois de editar a cópia de trabalho. Zero visitas não deve resultar em divisão inválida.
6. Em Propostas, filtre por cliente, validade próxima e aceitas. Confira o total da seleção. Use uma proposta aceita como base. O cliente deve estar em branco, os itens preenchidos e as datas renovadas. Ao sair sem salvar, confira que a proposta original permanece intacta e nenhuma cobrança foi criada.
