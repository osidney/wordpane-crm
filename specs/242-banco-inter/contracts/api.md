# Contratos

Todas as rotas internas exigem sessão, permissão de Financeiro e módulo ativo. A empresa vem da sessão.

| Método e caminho | Finalidade |
|---|---|
| GET /api/inter | Lista por página, situação e busca. Informa permissões e conexão sem os segredos bancários. |
| GET /api/inter/contacts | Busca por q ou seleciona por id. Exige operação. |
| POST /api/inter | Recebe requestId UUID, environment, amountCents, dueDate, description e payer com contactId, documento e endereço. Retorna a cobrança. |
| GET /api/inter/:id | Detalhes de uma cobrança acessível. |
| POST /api/inter/:id/sync | Consulta autenticada, com intervalo mínimo entre tentativas. |
| POST /api/settings/inter | Administração. Ações test, save, webhook e disconnect. |
| POST /api/webhooks/inter/:key | Aviso externo, individual ou em lote, com codigoSolicitacao. Somente antecipa a consulta, sem gravar valores ou estados do corpo recebido. |
| GET /fatura/inter/:id/:token | Fatura sem dados cadastrais do pagador. A rota /pdf devolve o arquivo do banco quando liberado. |

Não registre tokens, parâmetros de fatura, PDFs ou corpos das solicitações em logs de acesso. O link dá acesso ao boleto, que pode conter dados pessoais. Compartilhe apenas com o destinatário correto.
