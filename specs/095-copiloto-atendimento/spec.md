# Copiloto na Caixa de entrada

Quem pode operar a Caixa de entrada pode solicitar sugestões de resposta e de retomada a partir do histórico recente da conversa. O copiloto usa o provedor de IA configurado e inclui o catálogo quando habilitado para o agente e acessível para a pessoa.

As mensagens internas e os anexos não entram no contexto. A IA gera um texto para revisão e a pessoa pode editá-lo e adicioná-lo ao campo de resposta sem perder o rascunho existente. O envio continua sendo uma ação explícita da pessoa pelo fluxo normal da Caixa de entrada.

A retomada exige que a última mensagem seja da empresa e que a negociação não tenha sido ganha nem perdida. Mudanças no histórico, na atribuição ou no estado da conversa invalidam a sugestão. A API revalida o escopo após a chamada ao provedor e antes de aplicar a sugestão.

## Aceitação

- Com uma conversa acessível, gerar resposta, editar a sugestão e acrescentá-la a um rascunho existente. Conferir que nenhuma mensagem foi registrada como enviada.
- Gerar uma retomada após a empresa escrever. Repetir o teste após uma resposta do cliente e conferir a instrução para usar a sugestão de resposta.
- Durante a geração, receber uma nova mensagem ou transferir a conversa. Conferir que a sugestão é rejeitada se o histórico ou a atribuição mudar, e que uma transferência com perda de acesso retorna registro indisponível.
- Remover o acesso de operação à Caixa de entrada ou tentar a mesma chamada para outra organização. Conferir que o provedor não é chamado.
- Simular falha do provedor e conferir que o formulário exibe uma mensagem com orientação, preservando o rascunho existente.
