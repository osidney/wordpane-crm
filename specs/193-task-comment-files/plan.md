# Plano técnico

1. Aplicar a migração aditiva 0236 antes de servir a nova versão.
2. Usar o mesmo limite de arquivo e a mesma validação de conteúdo nas rotas de tarefa, edição, comentários e envio direto.
3. Gravar os anexos junto com o registro de origem. Reutilizar a leitura privada por tarefa e os metadados existentes para listar os anexos no histórico.
4. Verificar a colagem de arquivo e texto em navegadores, além de executar testes de isolamento, transação e migração.
