# Prévia dos anexos de tarefas

No simulador local da porta 3220, com Chrome instalado e as credenciais de teste em `.env.local-test`, execute `node --env-file=.env.local-test scripts/local/testar-previa-tarefas.mjs`. O roteiro cria uma tarefa exclusiva com TXT, PDF e PNG de comentário e a remove no final.

1. Na Lista, confira que o clipe indica três anexos e que a lista não baixa os arquivos. Abra o clipe, navegue nos dois sentidos e escolha um arquivo pelo nome. Confira o texto literal, a página do PDF e a imagem.
2. Baixe o arquivo selecionado. Feche a prévia com Escape. Confira também o clipe no Kanban, na Matriz, na Linha do tempo e nos cartões do Calendário. A tela de origem deve permanecer aberta.
3. Na ficha, abra um anexo pelo nome e outro pelo comentário. Confira que a prévia não abre outra aba nem baixa o arquivo automaticamente.
4. O roteiro também testa a recuperação após uma falha no download da prévia, o retorno do foco ao clipe e o zoom em tela estreita. Como complemento, confira que uma tarefa sem anexos não mostra o clipe.

## Reaproveitar etiquetas

Execute `node --env-file=.env.local-test scripts/local/testar-reuso-etiquetas.mjs` no mesmo simulador. O roteiro cria uma tarefa de origem, conclui a tarefa e reaproveita suas etiquetas em uma segunda tarefa. Confira a busca sem acentos, a cor original, a criação de uma nova cor, a edição no celular, o bloqueio de duplicatas e a remoção das duas tarefas de teste.
