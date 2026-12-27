# Contrato interno da Caixa de entrada

A sessão determina usuário e empresa em `/api/inbox/team`. O cliente recebe respostas privadas sem cache. O usuário nunca escolhe o remetente.

- `GET` lista os colegas com nome, foto, prévia e total individual de não lidas. `?summary=1` retorna apenas o total recebido ainda não lido.
- `GET ?peer=<membro>` devolve até 60 mensagens em ordem de envio e o indicador `more`. Para ler mensagens anteriores, informe `before` com o menor identificador já carregado.
- `POST` aceita `peer`, `text` de até 8.000 caracteres e `clientId` UUID. Repetir um envio com o mesmo texto e identificador devolve a mensagem original.
- `PATCH` aceita `peer` e `ids` de até 60 mensagens. Somente o destinatário pode confirmar leitura. O retorno informa a quantidade de registros atualizados.
- `GET /api/events` usa o evento `team.updated` com corpo `{}`, exclusivo das sessões dos participantes. Os destinatários consultam novamente a API ao receber o aviso e ao restabelecer a conexão.

A API rejeita entradas inválidas com HTTP 422. Uma sessão ausente resulta em 401. O bloqueio da Caixa de entrada resulta em 403. Uma conversa que o usuário não pode acessar resulta em 404.

## Extensões para diretório e grupos

- `GET ?workspace=1` retorna `me`, `peers`, `unavailable` e `groups`. Os perfis sem acesso à Caixa têm apenas identificador, nome e foto. O resumo de não lidas inclui mensagens individuais e de grupos.
- `POST` com `name` de 1 a 80 caracteres, `memberIds` com 1 a 99 colegas distintos e `clientId` UUID cria um grupo e retorna `{id}`. O servidor inclui o criador. Uma repetição só é aceita com mesmo nome e participantes.
- Para histórico, envio e leitura, use `group` UUID em lugar de `peer`. O servidor verifica a participação em cada operação. A resposta de histórico inclui `senderName`. O campo `read` de uma mensagem recebida indica a leitura do usuário atual. Em grupos, uma mensagem enviada mostra apenas a confirmação de envio.
