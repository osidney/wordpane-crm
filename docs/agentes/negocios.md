# Inteligência comercial, conhecimento e custos dos agentes

[Voltar ao roteiro](README.md)

Referência de implementação local [1.8.0](../../specs/154-agent-flows/spec.md), revisão `f07f563f`. As versões abaixo indicam o marco planejado para concluir cada frente. Os recursos antecipados permanecem na versão em que foram entregues. Nenhum item desta revisão tem homologação externa registrada.

## 1.11.0 — Inteligência comercial

**Objetivo.** A equipe deve distinguir uma negociação urgente de uma oportunidade com alta intenção de compra. O resultado da análise deve explicar a recomendação e respeitar as permissões do canal.

**Dependências.** Usar o roteamento e a pausa da série 1.8.x, os cenários de regressão da 1.9.0 e os alertas da 1.10.0. Validar com o comercial os limites de desconto, os critérios de reativação e as mensagens que exigem aprovação.

| ID | Funcionalidade | Estado | Evidência atual | Próxima entrega e critério de aceite |
| --- | --- | --- | --- | --- |
| COM-01 | Fila de urgência | Implementado | [Consulta](../../src/app/api/agent/opportunities/route.ts) e [pontuação](../../src/lib/agent-opportunities.ts) | Conferir até 20 conversas elegíveis, em ordem de urgência, com motivos, sugestão e link correto. Excluir grupos, testes, arquivadas e negócios fechados. |
| COM-02 | Intenção de compra e temperatura | Implementado | [Ficha comercial](../../src/components/agent/commercial.tsx) com classificação por sinais explícitos e correção humana justificada | Classificar o interesse em frio, morno ou quente com evidências e correção humana. Sem dados suficientes, indicar indeterminado. Atraso de atendimento sozinho não eleva a temperatura. |
| COM-03 | Objeções e recomendações | Implementado | [Revisão](../../src/app/api/agent/sales/route.ts) vinculada à mensagem, com recomendação editável, aprovação e rejeição | Registrar preço, prazo ou outra objeção na negociação, com referência à mensagem. Permitir editar e rejeitar a recomendação antes de usá-la. |
| COM-04 | Probabilidade de fechamento | Implementado | [Taxa histórica](../../src/lib/agent-sales.ts) por etapa com janelas de 120 e 60 dias e [teste de separação](../../tests/unit/agent-sales.test.ts) | Avaliar a previsão em negociações históricas separadas por período. Exibir amostra, intervalo analisado e erro observado. Ocultar o percentual quando a amostra for insuficiente. |
| COM-05 | Recuperação de negociações e follow-up | Implementado | [Recuperação](../../src/components/agent/recovery.tsx) ligada às regras e [testes](../../tests/unit/recovery-postgres.test.ts) do follow-up | Permitir uma sequência por etapa com prazo e autorização. Cancelar se houver resposta, intervenção humana, mudança de etapa ou encerramento. Repetir o evento não pode duplicar o envio. |
| COM-06 | Reativação de clientes inativos | Implementado | [Reativação](../../src/components/agent/reactivation.tsx) com prévia e validação no [envio](../../src/server/campaigns/worker.ts) | Definir público, intervalo e frequência. Mostrar uma prévia de elegíveis e excluídos. Conferir consentimento, bloqueios, canal e opt-out antes de cada envio. |
| COM-07 | Propostas e negociação autorizada | Implementado | [Composição](../../src/server/ai/sales-offers.ts) com aprovação de exceções e validação de preços no servidor | Compor vários itens do catálogo, validar valores no servidor e solicitar aprovação fora da alçada. Recusar preço desatualizado, produto ambíguo e desconto indevido. Manter cobrança e agendamento com confirmação própria. |
| COM-08 | Venda complementar | Implementado | [Complementos](../../src/components/agent/sales-offers.tsx) configurados pelo proprietário, com justificativa e recusa por conversa | Sugerir apenas produtos ativos e compatíveis com a compra. Exibir justificativa e aceitar recusa da equipe sem disparar mensagem. |

**Homologação comercial.** Começar com os [testes da fila](../../tests/unit/agent-opportunities.test.ts). Em uma instalação de teste, preparar duas contas com permissões distintas e casos de atraso sem intenção de compra, objeção de preço e cliente que pediu interrupção. Repetir o mesmo evento após uma falha simulada. Registrar a ordem, a mensagem de origem, a ação autorizada e quantas vezes ela ocorreu. Qualquer envio após pausa ou acesso a outra conta bloqueia a liberação.

## 1.12.0 — Conhecimento avançado

**Objetivo.** O atendente deve conseguir verificar quais fontes fundamentaram cada resposta e quais agentes podem consultá-las.

**Dependências.** Reutilizar as permissões e versões dos [perfis](../../specs/152-agent-policies/spec.md), a memória aprovada do contato e os testes do Laboratório. Escolher o serviço de indexação e OCR após comparar qualidade, custo e tratamento de documentos privados. Registrar o consumo desde a primeira chamada.

| ID | Funcionalidade | Estado | Evidência atual | Próxima entrega e critério de aceite |
| --- | --- | --- | --- | --- |
| CON-01 | Importação e revisão manual | Implementado | [Importador](../../src/app/api/agent/team/source/route.ts) e [editor](../../src/components/agent/team-ui.tsx) | Validar TXT, PDF com texto, DOCX e página HTTPS. Confirmar prévia, edição, remoção e reimportação sem duplicar a fonte. |
| CON-02 | Recuperação textual | Implementado | [Seleção de trechos](../../src/lib/agent-retrieval.ts) e [prévia](../../src/components/agent/retrieval.tsx) | Conferir até oito trechos relevantes sem duplicação. Consultar com e sem acentos. Uma busca sem correspondência deve retornar vazia. |
| CON-03 | Busca semântica e geração com fontes recuperadas | Parcial | [Seleção atual por palavras](../../src/lib/agent-retrieval.ts) integrada à [geração](../../src/server/ai/team-engine.ts) | Indexar por organização e escopo de acesso. Comparar perguntas parafraseadas com a busca atual. A resposta deve citar o trecho correto ou explicar a falta de evidência. |
| CON-04 | OCR de documentos digitalizados | Pendente | [Extração atual](../../src/app/api/agent/team/source/route.ts) depende da camada textual | Identificar páginas sem texto, extrair conteúdo com referência de página e pedir revisão quando houver baixa confiança. Falhas não devem substituir a versão aprovada. |
| CON-05 | Atualização programada | Parcial | [Atualização manual de páginas](../../src/components/agent/team-ui.tsx) | Permitir frequência, pausa, histórico e prévia das diferenças. Não duplicar conteúdo inalterado. Manter a última versão válida se a origem falhar. |
| CON-06 | Bases por empresa, departamento e agente | Parcial | [Base compartilhada e documentos por perfil](../../src/server/ai/team-engine.ts) | Configurar a visibilidade por departamento. Revogar acesso e comprovar que prévia, consulta e geração deixam de recuperar os documentos restritos. |
| CON-07 | Fontes na conversa e no Laboratório | Parcial | [Prévia local](../../src/components/agent/retrieval.tsx) identifica documentos selecionados | Registrar versão e trecho recuperado por atendimento. Permitir ao revisor autorizado abrir a origem e distinguir trecho consultado de evidência efetivamente citada. |
| CON-08 | Catálogo e dados atualizados do CRM | Parcial | [Catálogo autorizado](../../src/server/bot/catalog.ts) e [memória revisada](../../src/server/ai/team-memory.ts) | Consultar dados atuais antes de apresentar preços, prazos e ofertas. Uma alteração de preço no CRM deve prevalecer sobre um documento antigo. |

**Homologação do conhecimento.** Executar os [testes de recuperação](../../tests/unit/agent-retrieval.test.ts) e [memória](../../tests/unit/team-memory.test.ts). Montar perguntas de referência com resposta, versão e página esperadas. Incluir uma digitalização, duas perguntas equivalentes sem palavras em comum e um documento de outro departamento. Comparar com a versão anterior, registrar os acertos e verificar a restauração após uma importação inválida. Exigir zero trechos de fontes sem autorização.

## 1.13.0 — Gestão de custos e retorno financeiro

**Objetivo.** O proprietário deve saber quanto foi estimado, quanto foi efetivamente cobrado e quais parcelas ainda não foram apuradas.

**Dependências.** Definir identificadores únicos de execução para canais, fluxos, Laboratório, supervisor, voz e conhecimento. Reconciliar a moeda e as tarifas do provedor. Usar a regra de atribuição comercial da 1.11.0 para evitar dupla contagem de ganhos.

| ID | Funcionalidade | Estado | Evidência atual | Próxima entrega e critério de aceite |
| --- | --- | --- | --- | --- |
| CUS-01 | Estimativas, custo por ganho e CSV | Implementado | [Painel](../../src/components/agent/agent-costs.tsx) e [cálculos](../../src/lib/agent-costs.ts) | Conferir mês atual e últimos 30 dias separadamente. Exportar valores iguais aos exibidos. Não calcular custo por ganho sem custo conhecido ou sem ganhos. |
| CUS-02 | Orçamento mensal por agente | Implementado | [Limiares](../../src/lib/agent-controls.ts), [fuso da empresa](../../src/server/ai/team-budget.ts) e [decisão de atendimento](../../src/server/ai/team-engine.ts) | Simular 79%, 80% e 100%. Conferir aviso a partir de 80%, encaminhamento humano no limite e reinício no mês local. O controle atual é estimativo. |
| CUS-03 | Registro completo do consumo | Parcial | [Uso e preço por atendimento](../../src/server/ai/team-engine.ts) e [avaliações](../../src/app/api/agent/team/route.ts) | Registrar geração, classificação, tentativas, transcrição, voz, testes, supervisão, OCR e indexação. Conciliar por execução e provedor. Marcar preço desconhecido como pendente, sem tratá-lo como gratuito. |
| CUS-04 | Limites por canal, agente e empresa | Parcial | [Soma mensal por agente](../../src/server/ai/team-budget.ts) | Reservar saldo antes da chamada e reconciliar o consumo ao final. Duas requisições simultâneas não podem gastar a mesma reserva. Encaminhar para a equipe quando faltar saldo. |
| CUS-05 | Alertas financeiros e previsões | Parcial | [Aviso no painel](../../src/components/agent/supervision.tsx) | Configurar destinatários e limiares. Emitir um alerta por faixa e período. Mostrar a projeção mensal com a data de atualização e a cobertura dos dados. |
| CUS-06 | Retorno por canal, agente e período | Pendente | [Ganhos assistidos](../../src/app/api/agent/team/route.ts) podem envolver vários agentes | Escolher uma regra de atribuição e explicitar a base financeira. Uma venda atendida por dois agentes deve somar uma única vez no total. Não exibir retorno percentual com custo ausente ou zero. |

**Homologação financeira.** Executar os [testes de custos](../../tests/unit/agent-costs.test.ts) e [limiares](../../tests/unit/agent-controls.test.ts). Simular virada de mês, chamadas simultâneas, repetição de evento e falha após reserva. Em conta de teste autorizada, reconciliar um período fechado com o extrato do provedor, o painel e o CSV. Registrar divergências, operações sem preço e a regra de arredondamento antes de homologar.

## Registro de aceite

Para cada ID, registrar versão e revisão, ambiente, data, responsável, cenário, resultado esperado, resultado obtido e evidência sem dados pessoais. Conferir os fluxos de interface em desktop e celular, nos temas claro e escuro. Repetir com canal exclusivamente humano e agente pausado. Atualizar o estado para **Homologado** somente quando os critérios tiverem sido verificados e documentados.
