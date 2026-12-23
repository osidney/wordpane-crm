POST /api/platform/access usa um envelope autenticado por instalação, com janela de 60 segundos, resposta vinculada à requisição e bloqueio de repetição de mutações. As operações são status, reveal, reset, link, unlink e enter. A área de clientes nunca recebe a senha do CRM nem o token de recuperação.

POST /api/profile/platform-access exige sessão de proprietário, mesma origem e senha atual. POST /api/platform/enter aceita formulário com ticket de uso único de 45 segundos e origem vinculada, consome o ticket no banco e inicia a sessão do Better Auth.
