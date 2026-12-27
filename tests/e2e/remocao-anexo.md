# Remover anexos da tarefa

Use somente o simulador local em `127.0.0.1:3220`, com o Chrome instalado. Execute `node --env-file=.env.local-test scripts/local/testar-remocao-anexo.mjs` na raiz do projeto. O roteiro cria uma tarefa exclusiva e a remove ao terminar, mesmo em caso de falha.

1. Abra o clipe da tarefa com quatro arquivos. Cancele a primeira remoção e confira que a prévia permanece no mesmo arquivo e o total não mudou.
2. Confirme a remoção na prévia. O próximo arquivo deve aparecer. Ao fechar, o clipe deve mostrar três anexos sem atualizar a página.
3. Remova um anexo na ficha e outro no próprio comentário. Confira que o texto do comentário e o conteúdo do último arquivo permanecem intactos.
4. Remova o último arquivo, enviado em um comentário sem texto. Confirme que o histórico mantém o aviso de remoção após recarregar e que o total de anexos é zero.
5. Adicione um único anexo, abra o clipe na listagem e remova o arquivo. A prévia deve fechar e o clipe deve desaparecer sem recarregar a página.
6. Para cada remoção, confirme que a solicitação usa o identificador certo, retorna 204 e que o endereço do arquivo passa a retornar 404.
