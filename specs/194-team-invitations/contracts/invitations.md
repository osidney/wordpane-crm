# API interna de convites

Todas as escritas validam a origem e têm limite de tentativas. As respostas do fluxo de convite recebem `Cache-Control: private, no-store`. Os erros de negócio usam o formato comum `{error:{code,message}}`.

| Método e rota | Entrada | Sucesso |
| --- | --- | --- |
| GET /api/settings/team/invitations | Sessão do proprietário | 200 com `invitations` contendo id, name, email, createdAt e expiresAt |
| POST /api/settings/team/invitations | Proprietário, `{name,email}` ou `{id}` para substituir | 201 ou 200 com `{url,expiresAt}` |
| DELETE /api/settings/team/invitations | Proprietário, `{id}` | 204 |
| POST /api/team-invitations/preview | `{token}` | 200 com `{name,email,organizationName,expiresAt}` |
| POST /api/team-invitations/accept | `{token,name,email,password}` | 200 com `{ok:true}`, sem sessão |

A URL aponta para `/convite#<token>` no endereço configurado da aplicação. O token usa 32 bytes aleatórios em base64url. O nome aceita até 120 caracteres, o e-mail até 254 e a senha de 8 a 128 caracteres. A API pública não recebe papel, organização ou identificador de usuário.

Uma origem ou um papel sem autorização recebe 403. Conflito de endereço retorna 409. Convite indisponível retorna 410. O limite de tentativas retorna 429.
