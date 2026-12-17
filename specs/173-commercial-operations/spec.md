# Operação comercial · pacote local 1.29.0

Este pacote reúne as frentes 1.26 a 1.29 no mesmo build. Não há publicações intermediárias. A validação usa dados sintéticos. Não houve contato com clientes.

| Frente | Implementação para revisão | Evidência exigida antes de liberar |
| --- | --- | --- |
| 1.26 | Fila por prazo e responsável, proteção contra edição concorrente, interrupções | Abrir uma ficha, voltar à fila, pular, concluir, simular resposta, conferir Interrompidas |
| 1.27 | Preparação de WhatsApp e e-mail, confirmação, registro de tentativa e nova verificação no despacho. Ligação pelo discador do dispositivo | Verificar cada canal com destino autorizado, comparar fila, entrega e retorno. Testar revogação entre aprovação e envio |
| 1.28 | Diagnóstico da voz, especialista e revisão vinculados ao piloto, validação da linha e da regra de transferência | Ouvir a voz, interromper a fala, testar equipe disponível e indisponível, confirmar transcrição e tarefa |
| 1.29 | Indicadores por responsável dos planos atuais, separando atraso, respostas, vendas, descartes e revogações | Conferir números com o vendedor. Custos reais e conversão atribuída por agente e canal continuam pendentes |

## Modelo e operação

Aplicar as migrações em ordem. A 0173 registra o início do plano. Para planos existentes, o relógio de respostas começa na atualização. Histórico anterior é preservado, sem inferir quando a cadência começou. A 0174 registra tentativas e identifica os itens das filas. A 0175 acrescenta o perfil e a revisão do teste de voz. Não substituir a aplicação antiga até concluir as migrações.

A fila apresenta a primeira etapa planejada por empresa na ordem de vencimento. O filtro de hoje inclui atrasos no fuso da empresa. Cada página contém até dez empresas. O responsável ou a administração pode concluir e pular. A edição do plano verifica a revisão, o vínculo do responsável e a organização. Uma ação de fila não dispara mensagens.

A interrupção é calculada com os dados vinculados à empresa em cada consulta, transição ou despacho. A precedência é descarte, venda, revogação e resposta. Uma resposta posterior ao início pode vir de uma conversa vinculada fora de teste, de uma campanha identificada ou de uma thread de e-mail da empresa. O sistema não classifica a intenção das respostas nem detecta todas as recusas verbais. A remoção de um vínculo ou a mudança da permissão altera a leitura. A revisão de um plano interrompido exige retirar o plano e avaliar a causa antes de criar outro.

Cada plano admite até 12 tentativas. A chave de uma tentativa inclui organização, empresa, início e prazo da etapa. Uma solicitação assistida é imediata após a confirmação. Prazo é uma orientação de agenda e não um agendamento automático. A fila confirma o registro, não a entrega. Conferir Campanhas e Caixa de e-mail para o resultado. Ligações manuais exigem registrar o resultado. A confirmação de horário e custos é responsabilidade do operador. O sistema não orça tarifas de telefonia ou mensagens.

Os indicadores são uma fotografia de todos os planos atuais, independente da seleção de serviço. Um plano aparece uma vez, incluindo planos finalizados sem passos pendentes. Uma venda vinculada não prova que o contato gerou a venda. Os gastos de coleta por serviço continuam no relatório de buscas.

## Interfaces

- GET /api/prospecting/cadence-queue aceita owner, period (today, late, future, stopped ou all) e page. PATCH recebe id, revision e status (done ou skipped).
- GET /api/prospecting/companies/{id}/cadence devolve o motivo em stop. PATCH com revisão obsoleta ou plano interrompido mantido devolve conflito.
- GET e POST /api/prospecting/companies/{id}/execute preparam e confirmam a próxima etapa. O canal determina o formato de conteúdo e remetente. Confirmar exige revisão e destino atuais.
- GET /api/prospecting/report inclui cadence com contagens por responsável.
- O piloto de voz exige quatro campos de configuração. Consulte [homologação do especialista](../../tests/e2e/voice-specialist.md). O quarto campo é o destino autorizado para transferência. Configurações anteriores de três campos deixam a discagem desabilitada. O agente remoto continua com suas próprias instruções. A equipe confirma a disponibilidade humana e o plano de retorno manual.

## Verificação e reversão

Seguir [ensaio local](../../tests/e2e/commercial-pilot.md). Manter o piloto desligado até homologação autorizada. Antes de reverter servidores de envio, pausar as filas e revisar itens pendentes marcados prospect_cadence, pois versões anteriores não revalidam esses itens. Preservar o histórico de tentativas.

## Pendências para fechar o roteiro original

Revisão local de 17/12/2026 sobre bc1d85a1. Esta lista atualiza o estado das propostas de 1.26 a 1.29 do roteiro 172.

- [ ] Recompilar a instância local e repetir o ensaio do roteiro após o ajuste de espaçamento em Resultados. O componente isolado foi medido com um e dois responsáveis em 390 e 1440 px. A versão informada pelo serviço não distingue os dois builds.
- [ ] 1.26 — Verificar recusas fora dos vínculos reconhecidos. Resposta vinculada interrompe o plano, mas não equivale a uma revogação permanente.
- [ ] 1.27 — Separar custo desconhecido de tarifa zero, verificar limites de custo antes do envio e conciliar entrega com a tentativa. Hoje o operador confirma os custos.
- [ ] 1.28 — Tratar equipe indisponível e retorno sem depender de confirmação manual. Validar correspondência entre instruções do agente remoto e perfil do CRM.
- [ ] 1.29 — Medir atendimento, objeções e descadastros por equipe, custos e conversão por agente e canal. Separar venda atribuída de venda apenas vinculada.
- [ ] Homologar com destinatários autorizados. Registrar entrega, resposta, revogação, interrupção da fala, transferência com e sem equipe, transcrição, resumo e tarefa. Usar o formato de evidências do roteiro 172.
