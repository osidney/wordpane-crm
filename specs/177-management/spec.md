# Gestão autônoma por organização

Versão local 1.61.0. A migração aditiva 0189 cria o espaço, políticas, recomendações e trilha de decisões. Os controles seguem o acesso de Agentes de IA e exigem proprietário para configurar ou decidir.

## Critérios

- Expor 15 áreas em um só painel. Simular sem persistir resultados. O diagnóstico manual deve funcionar com a gestão pausada e nunca executar a recomendação.
- Exigir autorização explícita por área e ação. Validar a política, o vínculo do proprietário, os dados e a cota antes de executar. Evitar duplicação em ciclos concorrentes. Tratar efeitos e histórico na mesma transação.
- Preservar o atendimento existente e separar orientação por modelo de execução por regras. Bloquear o modelo no simulador. Permitir síntese diária quando configurada.
- Mostrar recomendações, histórico, avaliações e reversão quando segura. Oferecer a orientação no Meu dia sem expor a fila geral aos integrantes.

## Verificação

Com o banco local de demonstração ativo, executar `MANAGEMENT_DIAGNOSE_POSTGRES=1 MANAGEMENT_ENGINE_POSTGRES=1 MANAGEMENT_EXECUTE_POSTGRES=1 pnpm exec vitest run tests/unit/management-*.test.ts`. As suítes de integração copiam só a estrutura para bancos descartáveis.

Para verificar o navegador, usar `node --env-file="$LOCALENV" scripts/local/testar-gestao.mjs` na demonstração com um só integrante, sem políticas salvas e gestão pausada. O roteiro registra um diagnóstico manual para revisão. Consultar [guia e limites](../../docs/gestao.md).
