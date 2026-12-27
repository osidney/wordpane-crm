# Validação

Rode `pnpm exec vitest run tests/unit/team-messages.test.ts tests/unit/shared-events.test.ts`.

Para a integração, use um PostgreSQL local descartável com as migrações aplicadas, uma chave de teste e `DATABASE_URL` apontando para o banco `wordpane_equipe_qa`. O teste valida esse nome antes de criar registros temporários.

```sh
pnpm exec esbuild tests/integration/team-messages-smoke.ts --bundle --platform=node --format=esm --outfile=.tmp-team-smoke.mjs --alias:@=./src --packages=external
node .tmp-team-smoke.mjs
```

Complete a validação com [o roteiro de duas sessões](../../tests/e2e/conversas-equipe.md).
