# SMTP e e-mails de conta

Use uma instalação de teste com um capturador SMTP local e um certificado confiável para a aplicação.

1. Entre como proprietário e abra Configurações → E-mails do CRM. Salve a configuração TLS e envie um teste. Confirme o destinatário, nome do remetente e imagem de marca na mensagem capturada.
2. Defina uma conta com senha temporária. Confira o e-mail de boas-vindas com o endereço de login. Verifique que o conteúdo não inclui a senha.
3. Em Equipe, envie um convite. Reenvie enquanto o convite estiver pendente. Abra o link recebido e defina uma senha. Tente usar o mesmo link outra vez e confirme a rejeição. Confira a retirada da indicação de convite pendente.
4. Na tela de login, use Esqueci minha senha com o e-mail criado. Confirme que a mensagem chega. Solicite também para um e-mail desconhecido e compare as respostas da tela. Abra a redefinição, escolha outra senha e confira que o login anterior foi encerrado.
5. Use um membro da equipe para abrir as configurações de SMTP e tentar editar. Confira que a página e a API recusam a operação.
6. Desative o SMTP e confira que a inclusão por senha temporária funciona e que o convite por e-mail deixa de estar disponível.
