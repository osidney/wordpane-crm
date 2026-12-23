# Teste de desempenho da caixa de entrada

No simulador local, abrir /inbox com sessão de teste. Interceptar a resposta de mensagens de uma conversa para simular 1.000 itens com alturas variadas e uma citação da décima mensagem no último item. Nunca enviar as mensagens aos canais.

1. Verificar que o último item aparece e que há menos de 60 elementos com data-message-id em uma tela de 1.000 px de altura. Clicar na citação e confirmar a presença do item citado.
2. Disparar message.new e conversation.updated da mesma conversa na sequência. Conferir uma consulta de lista com ids contendo apenas a conversa alterada, sem salto ao fim. Rolar até o final e verificar a mensagem nova em 1280, 390 e 320 px.
3. Conferir que um arquivo PNG grande em um registro isolado de teste retorna uma prévia WebP pela URL com preview=1 e exige login. A mensagem exibe a prévia e o diálogo carrega o original com os mesmos bytes. Remover a amostra ao terminar.
4. Simular a reconexão. Verificar que uma consulta completa recupera alterações ocorridas durante a queda.
