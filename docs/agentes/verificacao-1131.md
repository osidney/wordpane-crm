# Verificação local da 1.13.1

Em 14/12/2026, o Codex verificou a revisão `76b08e9d` com uma organização de teste sem agentes publicados. O endpoint de saúde local confirmou 1.13.1. O piloto externo meucrm.wordpane.dev informou 1.8.2 em consulta de leitura.

## Resultados observados

| Área | Cenário e resultado esperado | Resultado observado |
|---|---|---|
| Laboratório | Selecionar a equipe inicial em rascunho e simular a compradora indecisa com Lia, Caio e equipe humana | Três acertos. Trocar Caio por Nina produziu uma divergência. |
| Encaminhamento | Pedir atendente na primeira mensagem | A jornada parou em 1 de 3 etapas. |
| Importação | Exportar a divergência, alterar o cenário e reimportar | A divergência voltou. Um JSON inválido exibiu alerta e preservou o roteiro. |
| Consumo | Cancelar o teste com IA e a comparação A/B antes da execução | Oito cancelamentos sem tentativa de escrita na API dos agentes. |
| Atualização | Atualizar duas instalações descartáveis em sequência e voltar à versão anterior | As duas passaram por 1.8.2, 1.13.1, reinício, 1.8.2 e 1.13.1. |
| Recuperação | Restaurar o backup em outro banco e retomar em processo novo | Duas revisões e PDF preservados. Retomada aprovada. |

Os cenários de interface foram repetidos em 1440 e 390 px, nos temas claro e escuro. Não houve excesso de largura na página durante as simulações. Nenhuma alteração foi publicada.

## Reprodução

- Siga [Jornadas](../../tests/e2e/agent-journeys.md), abrindo a guia Jornadas após entrar no Laboratório.
- Execute `pnpm exec vitest run tests/unit/agent-*.test.ts --maxWorkers=2`. Foram 164 aprovações e 11 testes condicionados a banco e recuperação. Dois casos haviam excedido cinco segundos com paralelismo padrão.
- Execute `node scripts/agent-pilot.mjs` com Docker. Foram 30 aprovações em três execuções, incluindo agora o arquivo de sequências de ações. Há sobreposição com a suíte anterior.
- Execute `node --test scripts/agent-rollout-check.test.mjs` para os três testes da verificação de versão.
- Com as imagens locais correspondentes, execute `node scripts/agent-canary.mjs wordpane-crm:b74c3ea wordpane-crm:local`.

## Limites

A simulação em instalações isoladas não homologa os provedores. BAS-07 segue parcial. Ainda é necessário validar agenda e cobrança em contas de teste e confirmar o canal, o contato e o modelo autorizados para a jornada externa. O roteiro de homologação das demais frentes permanece aberto.
