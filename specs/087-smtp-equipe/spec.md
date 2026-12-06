# SMTP e e-mails de conta

O proprietário configura o SMTP em Configurações → E-mails do CRM. O transporte usa TLS ou STARTTLS obrigatório e as credenciais ficam criptografadas na instalação. O painel apresenta o assunto e o conteúdo dos modelos usando a marca atual. O teste envia somente ao e-mail do próprio proprietário.

Em Equipe, o proprietário pode criar a conta e enviar um convite para a pessoa definir a senha. A lista mostra convites pendentes e permite reenviar. Quando o SMTP recusa o convite, a conta permanece pendente. A opção com senha temporária envia boas-vindas com link de acesso, sem incluir a senha no e-mail. Sem SMTP, o cadastro manual segue disponível.

A tela de login oferece redefinição depois que o SMTP é ativado. A resposta é a mesma para e-mails cadastrados e desconhecidos. Convites e redefinições usam tokens do Better Auth, válidos por uma hora e de uso único. A redefinição cancela as sessões anteriores.
