# Validação

Rode `pnpm exec vitest run tests/unit/team-messages.test.ts tests/unit/shared-events.test.ts`.

Para a integração, use um PostgreSQL local descartável com as migrações aplicadas, uma chave de teste e `DATABASE_URL` apontando para o banco `wordpane_equipe_qa`. O teste valida esse nome antes de criar registros temporários.

```sh
pnpm exec esbuild tests/integration/team-messages-smoke.ts --bundle --platform=node --format=esm --outfile=.tmp-team-smoke.mjs --alias:@=./src --packages=external
node .tmp-team-smoke.mjs
```

Complete a validação com [o roteiro de duas sessões](../../tests/e2e/conversas-equipe.md).

O teste cobre o diretório e os grupos da migração `0245_team_groups`, incluindo convites pendentes, empresas distintas, leitura individual, permissões revogadas, eventos, reenvio e remoção de membro. Use a mesma chave de teste durante toda a execução. Reserve uma conta de fora do grupo para validar a privacidade na interface.

Para o teste no navegador, inicie a aplicação em uma segunda instalação vazia e descartável, sem SMTP nem canais reais. Mapeie uma porta livre para o endereço de loopback e defina a mesma URL na aplicação e no teste. O roteiro recusa a porta 3220 do simulador persistente.

```sh
APP_BASE_URL=http://127.0.0.1:3321 EQUIPE_QA=descartavel PLAYWRIGHT_CHANNEL=chrome node scripts/e2e-conversas-equipe.mjs
```

O roteiro cria quatro contas fictícias, envia mensagens internas, abre um grupo e testa a privacidade em outra sessão. Defina `VISUAL_DIR` para gerar capturas. Descarte a instalação de teste ao concluir.
