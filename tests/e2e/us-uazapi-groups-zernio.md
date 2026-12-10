# Grupos Uazapi e módulo Zernio

1. Com duas conexões Uazapi de teste, envie uma mensagem de grupo às duas instâncias. Nenhum grupo deve aparecer com a opção inicial desativada.
2. Em **Configurações → Módulos → Conexões Uazapi**, habilite a opção na primeira conexão. Envie a mesma mensagem de grupo às duas novamente. O CRM deve exibir um único grupo, na primeira conexão, com nome e autor quando informados pelo webhook. A conversa privada do autor continua independente.
3. Responda pelo CRM e verifique se a requisição simulada aponta ao JID do grupo com a credencial da primeira conexão. Confirme que a Elo não recebe o turno e que não foi criado um lead.
4. Desative grupos. A conversa deixa de aparecer na lista e na busca, e o servidor bloqueia novos envios. Habilite novamente e confira o histórico.
5. Com as flags de implantação desativadas, ative Zernio em **Configurações → Módulos**. Abra **Gerenciar conexões** e verifique Instagram, Messenger, TikTok e a caixa de outras contas. Em outra organização, confirme que a ativação continua independente. Desative e reative o módulo na primeira organização e verifique a preservação dos vínculos.

A suíte `tests/unit/uazapi-integration.test.ts` cobre os eventos, o envio, a busca e a ativação por organização com Postgres local e chamadas da Uazapi simuladas. Execute com `UAZAPI_DATABASE_QA=1` em um banco local migrado.
