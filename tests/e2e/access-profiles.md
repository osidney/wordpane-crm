# Perfis de acesso

Use um banco vazio e descartável com todas as migrações e a aplicação em http://127.0.0.1:3267, sem SMTP ou integrações. O roteiro cria um proprietário e dois integrantes fictícios. Use uma nova base a cada execução.

```sh
CRM_PROFILE_E2E=disposable CHROME_CHANNEL=chrome node scripts/e2e-access-profiles.mjs
```

Omitir CHROME_CHANNEL usa o Chromium do Playwright. PROFILE_SCREENSHOTS aponta para uma pasta opcional onde gravar as capturas.

1. Conferir os seis modelos, criar um perfil e impedir duplicidade.
2. Testar proteção do proprietário, restrições de administrador, conta com senha e convite por link.
3. Rejeitar edições com impacto divergente ou revisão antiga. Aprovar a edição com a lista correta e conferir o vínculo depois do aceite.
4. Alterar o perfil da conta ativa e conferir o histórico. Tentar editar a biblioteca com uma conta sem permissão.
5. Abrir as telas de usuários e de perfis em desktop e conferir perfis no celular.

Validação complementar em `tests/unit/team-invites-postgres.test.ts` com `CRM_TEAM_INVITES_POSTGRES_TEST=1` e banco local migrado chamado `qa_invites_perfis`. O teste simula o SMTP. Conferir o bloqueio de edição coletiva quando conexões restritas deixariam alguém sem módulos e o vínculo de departamento no aceite.
