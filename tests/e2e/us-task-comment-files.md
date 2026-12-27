# Anexos de tarefas

Use uma instalação local com a migração 0236 aplicada e uma tarefa de teste. O roteiro automatizado em `node --env-file=.env.local-test scripts/local/testar-anexos-tarefa.mjs` cria e remove sua própria tarefa no simulador.

1. Ao criar uma tarefa, cole texto na descrição e uma captura com Ctrl+V ou ⌘V. Confirme que o texto permanece editável e que é possível retirar a captura antes de salvar.
2. Na tarefa aberta, clique no fundo da ficha e cole uma imagem. Verifique o aviso de envio, o anexo no painel lateral e a contagem de comentários inalterada.
3. No comentário, cole uma imagem e selecione um TXT. Verifique que os arquivos ainda não aparecem na lateral. Remova o TXT, adicione texto e uma menção válida e envie.
4. Confirme que o histórico e a lista lateral apontam para o mesmo download. Reabra a tarefa, confira o conteúdo e teste um envio apenas com anexo.
5. Tente um arquivo com conteúdo inválido. Confira se há aviso, se os arquivos pendentes podem ser retirados e se o texto permanece após a falha. Confirme que não existe comentário parcial.
6. Verifique que um membro externo à tarefa não obtém os bytes pelo link e que o arquivo não pode ser baixado sob o identificador de outra tarefa.
