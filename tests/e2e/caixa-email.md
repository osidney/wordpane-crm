# Caixa de e-mail com contas e permissões

1. Em um ambiente com banco de QA e servidores IMAP/SMTP controlados, confirme que a caixa fica oculta até ativar o módulo.
2. Ative o módulo, conecte duas contas com autenticação TLS e verifique o estado da primeira sincronização. Teste credenciais inválidas e um servidor indisponível.
3. Importe um e-mail de teste com anexo. Consulte o texto, baixe o anexo e sincronize novamente para confirmar que o histórico não duplica.
4. Marque como lido, arquive, restaure, adicione nota interna e atribua a conversa a uma pessoa autorizada.
5. Salve um rascunho, reabra, responda à mensagem e confira os cabeçalhos de resposta no servidor de teste. Agende um envio e confirme que a fila respeita a data. Cancele outro envio.
6. Cadastre ou vincule o remetente. Vincule uma etapa do funil, crie uma tarefa pelo e-mail e confirme que o link abre a mensagem original. Em uma conversa já existente no WhatsApp, confirme que a ação insere o texto no rascunho. Agende uma reunião e revise o convite antes de enviá-lo.
7. Na Prospecção, escreva para uma empresa com e-mail, envie ao servidor de teste e abra o histórico pelo link na ficha.
8. Com um membro sem acesso à conta, confirme que a caixa não aparece, a mensagem e o anexo não abrem pelo endereço direto e o vínculo da tarefa não dá acesso ao conteúdo. Com leitura habilitada, confirme que a aba funciona e o envio permanece bloqueado.
