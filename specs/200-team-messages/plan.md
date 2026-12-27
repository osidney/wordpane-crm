# Plano de integração

1. Aplicar 0242_team_messages pelo migrador normal antes de iniciar a versão do aplicativo. Preservar a chave de criptografia da instância junto aos backups.
2. Usar a sessão e a política da Caixa de entrada. Conferir os dois vínculos em cada consulta ou gravação e restringir a escrita ao próprio remetente. Confirmar leituras apenas em mensagens destinadas ao usuário.
3. Manter o histórico em tabela própria. Após o commit, avisar apenas os dois usuários pelo fluxo de eventos compartilhado por aba.
4. Reutilizar o layout da Caixa, os componentes de foto e link, e as cores das mensagens. Manter o editor separado do envio para clientes.
5. Verificar as permissões, a consulta paginada e a remoção de um membro em PostgreSQL isolado. Em caso de retorno à versão anterior, preservar a tabela e os dados.
