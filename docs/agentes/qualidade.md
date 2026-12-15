# Laboratório, aprendizado e supervisão

[Voltar ao roteiro](README.md)

Referência local de partida em 1.8.0, revisão `f07f563f`. Os estados descrevem a funcionalidade específica de cada linha. A 1.9.0 e a 1.10.0 estão implementadas localmente e aguardam homologação externa. A revisão de código e os testes simulados não comprovam homologação com provedores.

## 1.9.0 — Laboratório e aprendizado contínuo

A equipe deve conseguir reproduzir uma falha, testar a correção e decidir se publica a mudança. A memória de um contato permanece separada das instruções gerais de um agente.

| ID | Funcionalidade | Estado | Evidência atual | Próxima entrega e critério de aceite |
| --- | --- | --- | --- | --- |
| LAB-01 | Jornadas de roteamento com personagens | Implementado | [Motor de jornadas](../../src/lib/agent-journeys.ts) e [testes](../../tests/unit/agent-journeys.test.ts) | Revalidar as condições de 1.8.x. Até 12 mensagens devem mostrar o destino esperado, o obtido e eventuais conflitos. O pedido de atendimento humano encerra a jornada sem envio externo. |
| LAB-02 | Comparação A/B e casos de regressão manuais | Implementado | [Comparação](../../src/components/agent/compare.tsx) e [critérios](../../tests/unit/agent-compare.test.ts) | Confirmar que dois perfis recebem os mesmos casos, até cinco por conjunto, com notas e ações esperadas. Cancelar antes de executar deve gerar zero chamadas. Importar o JSON deve reproduzir os critérios. |
| LAB-03 | Jornada completa com múltiplos agentes e modelos | Implementado | [Jornadas com modelo](../../src/components/agent/journeys.tsx) com confirmação de créditos, contexto, ações simuladas e parada humana | Unificar a execução em ambiente de teste. Uma triagem deve entregar contexto ao comercial e depois a uma pessoa. Mostrar a resposta, o destino e as ações simuladas por passo, sem alterar registros reais. |
| LAB-04 | Histórico permanente e comparação entre versões | Implementado | [Histórico A/B](../../src/components/agent/comparison-history.tsx) cifrado por organização, com revisão, modelo, notas, reutilização e exclusão | Persistir os resultados da central por organização, revisão, caso e modelo. Ao reabrir a tela, reproduzir as notas e diferenças com a revisão anterior. Permitir excluir dados conforme a política de retenção. |
| LAB-05 | Bloqueio de publicação por cenários críticos | Implementado | [Prova de roteamento](../../src/server/ai/team-critical.ts) da configuração inteira, com até 20 casos adicionais e um teste de pedido humano por canal automático. A avaliação de qualidade do modelo segue separada | Associar cenários obrigatórios à revisão das regras, ferramentas e perfis. Bloquear no servidor a ativação automática com teste crítico falho, vencido ou ausente. Uma edição relevante deve invalidar a aprovação. |
| LAB-06 | Coleta de correções e perguntas sem resposta | Implementado | [Fila de aprendizado](../../src/server/ai/team-learning.ts) com correções enviadas, sinalização manual de dúvidas, contagem de repetições, máscaras de padrões conhecidos e cifragem | Registrar sugestões de aprendizado com origem e motivo, ocultar dados pessoais e agrupar dúvidas repetidas. Corrigir uma fala deve gerar uma sugestão revisável sem mudar o agente publicado. |
| LAB-07 | Aprovar, rejeitar e reverter aprendizados | Implementado | [Revisão do proprietário](../../src/components/agent/learning.tsx) com justificativa, histórico, recuperação e reversão em rascunho | Criar fila persistente por agente, com comparação antes e depois, revisor, data e justificativa. Rejeitar mantém a versão intacta. Aprovar gera rascunho que passa por LAB-05. Restaurar a versão anterior deve preservar a trilha de revisão. |

**Ordem de execução.** Estabilizar as condições de 1.8.x com LAB-01 e LAB-02. Definir o histórico de LAB-04 antes da execução integrada de LAB-03 e do bloqueio de LAB-05. Desenvolver LAB-06 e LAB-07 com dados fictícios até concluir o isolamento e a revisão de permissões.

## 1.10.0 — Supervisor inteligente

O supervisor deve identificar riscos, encaminhar incidentes e acompanhar a resolução. A equipe controla quais canais podem ser analisados e quais medidas o supervisor pode tomar.

| ID | Funcionalidade | Estado | Evidência atual | Próxima entrega e critério de aceite |
| --- | --- | --- | --- | --- |
| SUP-01 | Avaliação manual individual e em lote | Implementado | [Fila de revisão](../../src/components/agent/supervision.tsx), [executor](../../src/lib/agent-audit.ts) e [testes](../../tests/unit/agent-audit.test.ts) | Validar lotes de até cinco decisões da última ocorrência por conversa entre os 100 registros recentes. Interromper impede novas chamadas. Uma falha do provedor deve parar o lote e preservar os resultados obtidos. |
| SUP-02 | Auditoria automática configurável | Implementado | [Fila persistente](../../src/server/ai/supervisor-queue.ts) por canal e perfil, amostra e orçamento estimado, com [testes em PostgreSQL](../../tests/unit/supervisor-queue.test.ts) | Criar ativação explícita por canal e agente, amostragem, limite de gasto e fila com retomada. Reprocessar o mesmo evento não duplica a análise. Respeitar canais excluídos, isolamento da empresa e limite do provedor. |
| SUP-03 | Insatisfação, respostas incorretas e promessas indevidas | Implementado | [Avaliador](../../src/server/ai/supervisor-audit.ts) usa a revisão, o texto efetivo e as fontes registradas. Envios antigos podem ter evidência insuficiente | Distinguir o que foi sugerido do que foi enviado. Comparar a resposta efetiva às políticas, preços e fontes autorizadas da revisão vigente. Sinalizar evidência insuficiente quando faltar contexto. |
| SUP-04 | Alertas e intervenção humana | Implementado | [Alertas](../../src/server/ai/supervisor-alerts.ts) por acesso à conversa, responsável e pausa opcional até resolução justificada | Vincular risco, responsável e política de intervenção. Um incidente grave deve gerar um único alerta para quem tem acesso. Se a pausa estiver autorizada, impedir o próximo envio automático até liberação registrada. |
| SUP-05 | Histórico de incidentes e recomendações | Implementado | [Histórico](../../src/app/api/agent/supervisor/route.ts) com parecer cifrado, revisor e envio para aprendizado por turno | Guardar risco, decisão, responsável e resolução por organização. Encaminhar uma melhoria a LAB-07 sem duplicá-la e sem alterar instruções automaticamente. |
| SUP-06 | Relatórios diários e semanais de qualidade | Implementado | [Supervisor](../../src/components/agent/supervisor.tsx) com dia e sete dias no fuso da empresa, filtros e indicadores. Exibição interna sem envio externo | Mostrar cobertura, riscos, transferências, reincidências e tempo de resolução por período, agente e canal. Reconciliar os totais com SUP-05 no fuso da empresa. Exibir no CRM e exigir configuração explícita para envio externo. |

**Ordem de execução.** Revalidar SUP-01 e definir o registro de SUP-05. Testar SUP-03 com cenários conhecidos do Laboratório. Habilitar SUP-02 inicialmente em observação, com controle de consumo e sem intervenção automática. Liberar SUP-04 por política após conferir os alertas. Fechar SUP-06 com dados reconciliados.

## Homologação por versão

Usar uma organização de teste, um proprietário e um usuário sem acesso. Conferir desktop e celular de 390 px nos temas claro e escuro. Em ambas as versões, registrar revisão, data, cenário, resultado esperado, resultado observado, evidência sem dados pessoais e responsável antes de alterar um estado para **Homologado**.

- [ ] **1.9.0** Executar os [roteiros de jornadas](../../tests/e2e/agent-journeys.md) e de [fluxos](../../tests/e2e/agent-flows.md). Repetir uma jornada com modelo de teste autorizado e verificar a ausência de gravações em conversas, agenda, cobranças e negociações reais.
- [ ] **1.9.0** Forçar falha crítica, conferir o bloqueio de publicação, corrigir em rascunho e testar novamente. Validar uma sugestão rejeitada, uma aprovada e uma restauração. Outra organização não pode consultar os registros.
- [ ] **1.10.0** Simular ausência de texto, limite de requisições, indisponibilidade, repetição do mesmo evento e reinício do serviço. Confirmar que o limite de consumo e as exclusões de canal prevalecem.
- [ ] **1.10.0** Comparar uma sugestão descartada com uma promessa indevida efetivamente enviada no ambiente de teste. Conferir destinatário, alerta único, pausa autorizada, retomada e totais diário e semanal.
