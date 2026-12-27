# Contrato de suporte v1

- `POST /api/platform/support` recebe até 4096 bytes no envelope `support:activate:v1` com id, origin, nonce, issued e grant. Exige uma única organização com um único proprietário ativo, data dentro de 60 segundos e origem HTTPS confiável. A confirmação `support:ready:v1:<nonce>` contém ready e grant.
- `GET /api/inbox/support?summary=1` informa active, open e canReply. A listagem aceita page e status opcional open ou waiting_customer. O detalhe aceita ticket e page. Limites de 20 chamados e 50 respostas. Primeira página com dados mais recentes.
- `POST /api/inbox/support` aceita action reply ou close, ticket e clientId em UUID. Somente reply exige message de 1 a 6000 caracteres. Uma repetição da mesma tentativa mantém o clientId.
- O servidor CRM consulta `POST /api/internal/support` na plataforma com id e body. O envelope `support:query:v1` inclui operador, autorização, timestamp, nonce e comando. A plataforma confere destino, instalação e disponibilidade dentro da transação. A resposta usa `support:result:v1:<nonce>`. A troca externa não permite redirecionamentos.

As rotas da caixa exigem sessão e privilégio platformSupport. Leitura requer acesso à caixa e escrita requer operação. O resumo inativo oculta o atalho. Em caso de revogação a fila não pode consultar ou alterar protocolos. Falhas de comunicação retornam indisponibilidade.
