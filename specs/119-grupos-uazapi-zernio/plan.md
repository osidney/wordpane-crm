# Plano de integração

Documentação escrita após a implementação inicial.

1. Aplicar a migração aditiva antes de iniciar a aplicação. A preferência por conta começa desativada.
2. Reutilizar o webhook e o transporte Uazapi. Usar a identidade do grupo vinculada à conexão, com autor separado no registro da mensagem.
3. Aplicar a preferência na configuração remota, na ingestão, na consulta da Caixa de entrada e no envio. Manter atendimento humano em grupos.
4. Reutilizar a configuração dos canais e o catálogo de módulos já existentes. Resolver a organização por sessão nas telas e pela conta autenticada no processamento dos webhooks.
5. Verificar a migração e o contrato com um Postgres isolado, Uazapi simulada e o roteiro de aceitação.
