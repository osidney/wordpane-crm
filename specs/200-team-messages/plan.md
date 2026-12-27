# Plano de integração

1. Aplicar 0242_team_messages pelo migrador normal antes de iniciar a versão do aplicativo. Preservar a chave de criptografia da instância junto aos backups.
2. Usar a sessão e a política da Caixa de entrada. Conferir os dois vínculos em cada consulta ou gravação e restringir a escrita ao próprio remetente. Confirmar leituras apenas em mensagens destinadas ao usuário.
3. Manter o histórico em tabela própria. Após o commit, avisar apenas os dois usuários pelo fluxo de eventos compartilhado por aba.
4. Reutilizar o layout da Caixa, os componentes de foto e link, e as cores das mensagens. Manter o editor separado do envio para clientes.
5. Verificar as permissões, a consulta paginada e a remoção de um membro em PostgreSQL isolado. Em caso de retorno à versão anterior, preservar a tabela e os dados.

## Grupos e diretório na versão 5.6.0

1. Executar a migração aditiva 0245 pelo migrador normal. Preservar o histórico individual. Em caso de retorno à versão anterior, manter as novas tabelas.
2. Reutilizar as verificações do vínculo ativo e da permissão da Caixa em cada operação. Separar a lista de perfis sem acesso dos dados das conversas e limitar os grupos ao participante autenticado.
3. Criar grupo e vínculos na mesma transação. Após a gravação, avisar por SSE somente os participantes ativos. Na leitura em grupo, atualizar apenas o próprio usuário.
4. Reutilizar editor, paginação e eventos do chat individual com chave separada por tipo de destino. Validar em PostgreSQL descartável e no navegador.
