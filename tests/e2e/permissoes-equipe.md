# Permissões da equipe

Execute em uma instalação local com PostgreSQL e contas de teste. Use contextos de navegador diferentes para o proprietário e cada atendente. O ensaio automatizado usa os serviços do Docker Compose local e exclui os próprios dados ao terminar. Execute na raiz do CRM:

```sh
node --env-file=.env.local-test scripts/local/testar-permissoes.mjs
```

1. Crie um grupo e dois membros. Aplique Atendimento e desligue a triagem do primeiro. Crie uma conversa de teste com uma mensagem de texto única, atribua ao segundo e confira que o primeiro não a encontra na lista, pela busca ou por um link de mensagem ou anexo. Um contato vinculado não deve aparecer na busca de contatos.
2. Atribua a conversa ao primeiro. Confirme que ele vê a conversa e que o segundo com escopo Minhas conversas perde o acesso. Remova a atribuição. Confirme que somente quem tem triagem ou compartilhamento direto vê a conversa.
3. Coloque os dois no mesmo grupo e aplique Comercial. Confirme que ambos veem a conversa atribuída. Marque a conversa como confidencial. Confirme que o integrante sem atribuição perde o acesso. Compartilhe diretamente e confira a recuperação do acesso.
4. Altere o acesso à Caixa de entrada para Somente visualizar. Confira leitura de mensagens e ausência de permissão para adicionar uma nota. Remova o acesso ao módulo e confira a negativa pela API e em URL direta.
5. Use um contato, tarefa, retorno ou reunião que aponte para a conversa protegida. Confira que os dados não aparecem nas telas indiretas e que o proprietário continua com acesso.
6. Experimente exportar contatos sem permissão. Conceda a ação, repita a exportação e confira que o CSV tem apenas contatos do escopo.
