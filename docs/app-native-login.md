# Login do aplicativo WordPane CRM

O cliente usa o navegador do sistema para aproveitar login por senha ou código e a marca do CRM. O aplicativo não recebe a senha nem reaproveita o cookie do navegador. Cada autorização cria uma sessão Better Auth independente. Esta integração é própria do CRM e não altera o OAuth da API v1.

1. Valide a origem HTTPS da instalação, sem credenciais, caminhos ou redirecionamentos para outros hosts. HTTP fica restrito ao loopback de testes.
2. Gere dois valores independentes com 32 bytes aleatórios cada, em base64url sem preenchimento. Use um como `state` e outro como `verifier`. Guarde os dois temporariamente vinculados à origem escolhida. Calcule `challenge = BASE64URL(SHA256(ASCII(verifier)))` conforme RFC 7636.
3. Abra `/app-connect?challenge=...&state=...` no navegador externo. O login volta para essa tela. Confira o endereço, a conta e a solicitação antes de autorizar. O formulário assinado expira em cinco minutos. O navegador deve enviar o POST de mesma origem para `/api/app/authorize`.
4. Aceite somente `wordpanecrm://auth/callback`. Valide o estado de uso único antes de processar o `code` ou `error=access_denied`. Descarte solicitações sem correspondência. Nunca aceite destino de troca fornecido pelo callback.
5. Em até 90 segundos envie POST JSON `{"code":"…","verifier":"…"}` para `/api/app/exchange` exclusivamente na origem inicial, sem cookies e sem seguir redirects. Use o agente HTTP nativo com um User-Agent identificável. A troca exige que a sessão original ainda exista e que o usuário siga vinculado à empresa. O banco consome a concessão atomicamente. A resposta 200 contém `{"ok":true,"expiresAt":"…"}` e o cookie de sessão em `Set-Cookie`. Autorização inválida ou reutilizada retorna 401. Reinicie a autorização se perder a resposta.
6. Proteja a sessão no armazenamento seguro do aparelho, por origem e usuário. Nunca envie cookies a outros hosts nem grave segredos em logs. Em escritas, envie o cabeçalho Origin da instalação. Preserve alterações em Set-Cookie de `GET /api/auth/get-session`. Encerre com POST `/api/auth/sign-out` e apague a sessão local. Revogar o dispositivo não encerra a sessão original.

## Validação

- `pnpm exec vitest run tests/unit/native-login.test.ts tests/unit/native-session.test.ts`
- Com o build de teste local ativo, `node --env-file=.env.local-test scripts/local/testar-login-nativo.mjs` valida o fluxo HTTP em 127.0.0.1:3220 e encerra as duas sessões temporárias.
- Conferir também a associação de protocolo em cada sistema operacional e o retorno do navegador em aparelho real. O esquema personalizado não comprova a identidade do aplicativo. Antes da distribuição pública, avaliar links HTTPS verificados por domínio e homologar a segurança de cada plataforma.
