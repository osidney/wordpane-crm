# Teste de desempenho da caixa de entrada

No simulador local, abrir /inbox com sessão de teste. Interceptar a resposta de mensagens de uma conversa para simular 1.000 itens com alturas variadas e uma citação da décima mensagem no último item. Nunca enviar as mensagens aos canais.

1. Verificar que o último item aparece e que há menos de 60 elementos com data-message-id em uma tela de 1.000 px de altura. Clicar na citação e confirmar a presença do item citado.
2. Disparar message.new e conversation.updated da mesma conversa na sequência. Conferir uma consulta de lista com ids contendo apenas a conversa alterada, sem salto ao fim. Rolar até o final e verificar a mensagem nova em 1280, 390 e 320 px.
3. Conferir que um arquivo PNG grande em um registro isolado de teste retorna uma prévia WebP pela URL com preview=1 e exige login. A mensagem exibe a prévia e o diálogo carrega o original com os mesmos bytes. Remover a amostra ao terminar.
4. Simular a reconexão. Verificar que uma consulta completa recupera alterações ocorridas durante a queda.

## Posição de leitura

No simulador, execute `node --env-file=.env.local-test scripts/local/testar-leitura.mjs` com pelo menos duas conversas abertas na conta de demonstração.

Interceptar também o PATCH de leitura das conversas de teste, sem alterar os registros locais.

1. Com 1.000 mensagens alternadas (índice 0 recebido, 1 enviado) e contador de 120 não lidas, abrir a conversa. O divisor `[data-unread-start]` deve aparecer junto da mensagem 760, mesmo após zerar o contador na lista. Carregar uma imagem antes do divisor e conferir a mesma posição.
2. Trocar para uma conversa já lida e verificar que `[data-thread-scroll]` chega ao final, mesmo quando a última imagem ganha altura. Rolar para cima e aguardar novas mensagens sem perder a posição de leitura.
3. Escolher um resultado antigo em “Buscar nesta conversa”. Conferir se ele fica visível e destacado, mesmo fora da janela inicial.
4. Atrasar a consulta de A e voltar para B antes da resposta. A resposta atrasada não deve aparecer em B nem disparar a marcação de leitura de A. Repetir com falha na consulta.
5. Abrir uma conversa lida de 80 itens e subir várias mensagens. Acrescentar o 81º item e confirmar que a mesma mensagem continua no topo. Ao voltar para o fim, verificar que a última mensagem aparece e apenas as linhas da janela estão montadas.
