# Validação

Execute `pnpm exec vitest run tests/unit/team-invites-http.test.ts`. Para o teste de concorrência, configure `DATABASE_URL` em uma base PostgreSQL descartável local com nome iniciado por `qa_invites_` e migrações aplicadas. Execute `CRM_TEAM_INVITES_POSTGRES_TEST=1 pnpm exec vitest run tests/unit/team-invites-postgres.test.ts`.

Em seguida, siga [o roteiro de convite e acesso](../../tests/e2e/convite-equipe.md) no simulador. Verifique o fluxo em uma janela de proprietário e outra sem sessão. Confirme que abrir a prévia não cria uma conta. Confira que a equipe mostra os dados finais do novo membro após o aceite.
