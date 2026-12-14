# Implementação e validação

A migração 0148 mantém uma linha em funnel_notice por negociação ativa com entrada posterior à migração ou por vínculo pendente. Os gatilhos atualizam a fila na transação de origem. A migração incorpora revisões abertas. O identificador muda a cada nova entrada, isolando leituras atrasadas. A exclusão da origem remove a referência.

GET /api/pipeline/action-reminders reúne até 30 avisos de cada tipo por organização e membro, respeitando a visibilidade do contato. PATCH registra a leitura individual no campo seen_by. O CRM atualiza a fila por eventos, ao recuperar foco e a cada 30 segundos. O link de revisão usa um UUID e a página verifica o acesso antes de consultar os dados.

Execute tests/e2e/funnel-notices.sql em uma base de demonstração com dois funis e siga tests/e2e/formularios-pipeline.md. Verifique que a migração termina antes de liberar a aplicação. Para reverter o aplicativo, mantenha a tabela adicional e os dados de leitura.
