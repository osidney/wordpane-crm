# Base operacional e fluxos

[Voltar ao roteiro](README.md)

## 1.7.0 · Base preservada

As entregas das versões 1.5 a 1.7 continuam como testes de regressão em todos os marcos.

| ID | Funcionalidade | Estado | Evidência atual | Próxima entrega e critério de aceite |
|---|---|---|---|---|
| BAS-01 | Vários perfis, departamentos e permissões | Implementado | [Editor](../../src/components/agent/team-ui.tsx) | Publicar dois agentes com ferramentas distintas em ambiente de teste. Cada um deve acessar apenas os dados e ações permitidos. |
| BAS-02 | Modos por canal e conta | Implementado | [Motor](../../src/server/ai/team-engine.ts) | Na mesma empresa, comprovar ausência de inferência no canal humano, previsão sem envio em observação, aprovação em copiloto e resposta no automático. Repetir com pausa, grupo e intervenção humana. |
| BAS-03 | Transferência entre agentes e equipe | Implementado | [Decisões](../../src/lib/agent-team.ts) | Validar triagem → vendas → equipe, preservando a conversa e o contexto autorizado. Bloquear retorno circular e destino indisponível. |
| BAS-04 | Memória aprovada por contato | Implementado | [Memória](../../src/server/ai/team-memory.ts) | Testar usuários com permissões diferentes e edição concorrente. Confirmar isolamento entre organizações e agentes sem acesso ao histórico. |
| BAS-05 | Sequência de duas a cinco ações | Implementado | [Plano](../../src/server/ai/team-actions.ts) | Validar aprovação conjunta, execução parcial registrada e reenvio sem duplicar ações. Cobrança e agendamento seguem confirmações próprias. |
| BAS-06 | Histórico de versões e restauração da equipe | Implementado | [Central](../../src/components/agent/central.tsx) | Restaurar como rascunho, verificar permissões e publicar em teste. Recusar edição baseada em revisão antiga. |
| BAS-07 | Integrações sensíveis | Parcial | [Confirmação](../../src/server/ai/team-confirm.ts) | Homologar em contas de teste. Comprovar que valor, oferta, horário e contato obedecem à autorização e que códigos expirados ou reutilizados falham. |

## 1.8.x · Construtor de fluxos

| ID | Funcionalidade | Estado | Evidência atual | Próxima entrega e critério de aceite |
|---|---|---|---|---|
| FLX-01 | Ordenar blocos de roteamento | Implementado | [Construtor](../../src/components/agent/flow-builder.tsx) | Reordenar por arraste, setas e teclado. Reabrir a versão e conferir a ordem no Laboratório. |
| FLX-02 | Condições de entrada e destino humano | Implementado | [Testes](../../tests/unit/agent-team.test.ts) | Variar conta, funil, etapa, prioridade comercial, cidade, intenção e horário. Confirmar que as exceções vêm antes da regra geral. |
| FLX-03 | Revisão antes de publicar | Implementado | [Diagnóstico](../../src/lib/agent-flow-review.ts) | Colocar uma exceção após uma regra geral. O aviso deve indicar a causa e desaparecer ao corrigir a ordem, sem publicar ou consumir créditos. |
| FLX-04 | Editor de ramificações conectadas | Parcial | [Transferências atuais](../../src/components/agent/team-ui.tsx) | Desenhar e aprovar mockup desktop e celular. Conectar entrada, condição e dois destinos, duplicar e remover blocos, validar saídas sem destino e ciclos e reabrir o rascunho sem perder conexões. |
| FLX-05 | Execução de condições encadeadas | Parcial | [Roteador atual](../../src/lib/agent-team.ts) | Compartilhar o executor entre a simulação e os eventos reais. Para cada caminho registrar o bloco percorrido e a condição avaliada. As versões antigas mantêm o mesmo destino. |
| FLX-06 | Espera persistente e retomada | Pendente | [Limites atuais](../../specs/154-agent-flows/spec.md) | Salvar prazo em banco com versão do fluxo e identificador único. Reiniciar durante a espera e executar uma única vez. Cancelar na resposta, pausa, transferência humana ou perda de permissão. |
| FLX-07 | Ações no CRM e mensagens por bloco | Parcial | [Ferramentas](../../src/server/ai/team-actions.ts) | Conectar tarefas, funil, agenda, propostas, textos, áudios e documentos. Revalidar canal, acesso e confirmação imediatamente antes da ação. A simulação não pode gravar nem enviar nada. |
| FLX-08 | Histórico e tratamento de falhas por execução | Parcial | [Resultados por turno](../../src/app/api/agent/team/route.ts) | Exibir versão, caminho, horários, estado e falha por bloco. Repetir só a etapa segura, sem duplicar efeitos. Registrar cancelamento e operador responsável. |
| FLX-09 | Compatibilidade e publicação gradual | Pendente | [Roteiro de teste atual](../../tests/e2e/agent-flows.md) | Testar importação da equipe anterior, fluxos em andamento e restauração no piloto. Conferir versão e comportamento antes de avançar para outra instalação. |

### Cenário de aceite do construtor

Uma mensagem de orçamento vai para vendas. A equipe aprova uma proposta. Após 24 horas, um retorno fica disponível apenas se ainda não houve resposta e o contato continua elegível. Em uma segunda execução o cliente responde antes do prazo, cancelando o retorno. Em uma terceira, o cliente pede uma pessoa e a IA deixa de atuar. Repetir após reiniciar o serviço durante a espera.
