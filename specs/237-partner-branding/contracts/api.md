# Sincronização da Área de Clientes

`POST /api/platform/branding` usa o canal autenticado da instalação, com finalidade `branding:request:v1`. O corpo em texto simples deve ter tamanho declarado de no máximo 1 MiB. Dados enviados em cada solicitação:

- `nonce` UUID novo, `issued` em milissegundos dentro de 60 segundos, `installationId` UUID e `revision` inteira positiva.
- `action` igual a `apply` exige `branding` com nome, descrição, boas-vindas, cor principal e opcionais paleta, logotipo e ícone. Imagens estáticas em PNG, JPEG ou WebP, até 256 KiB e quatro milhões de pixels cada.
- `release` não recebe marca.

A resposta usa a finalidade `branding:reply:v1:<nonce>` e devolve `revision` e `status`. O painel aceita apenas `applied` ou `released` da respectiva operação e revisão. Conteúdo inválido, conflito e falha são sinalizados por `invalid`, `conflict` e `error`. Repetir a mesma revisão com o mesmo conteúdo é seguro. Outra instalação, uma revisão menor ou alteração de conteúdo na mesma revisão não são aceitas. A operação é recusada em bancos com mais de uma organização.

As APIs locais rejeitam alteração de identidade gerenciada com 403. A atualização estrita de `currency` pelo proprietário continua aceita em `PUT /api/settings/branding`.
