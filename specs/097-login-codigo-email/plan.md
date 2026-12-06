# Implementação

- Persistir a opção junto ao SMTP e limitar os desafios a um registro por usuário e organização. Guardar apenas o HMAC do código.
- Usar o mesmo controle de origem e a criação de sessão da autenticação existente. Consumir o desafio atomicamente e validar o vínculo do usuário antes do acesso.
- Reaproveitar o SMTP, o modelo de e-mail de conta e o redirecionamento seguro do login.
