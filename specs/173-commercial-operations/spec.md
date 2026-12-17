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

## Revisão local 1.29.1

Este complemento substitui os limites descritos acima para bloqueios, custos e indicadores. Aplique 0176, 0177 e 0178 em sequência. As novas regras de recusa automática processam mensagens recebidas após a migração. Não há importação retroativa de recusas nem atribuição retroativa de vendas.

| Frente | Como conferir | Regra |
| --- | --- | --- |
| 1.26 | Empresa → Cadência comercial → Recusas e novo consentimento | Resposta avulsa pelo mesmo número ou e-mail interrompe o plano. Comandos inequívocos isolados em texto bloqueiam o destino. Registrar voz e texto livre manualmente. Administração libera com evidência. Um plano anterior à liberação continua parado. |
| 1.27 | Tentativas e custos → tarifas e limite | A tarifa é estimada por tentativa. O teto da organização vale por plano. Com teto configurado, uma tarifa desconhecida impede a confirmação. Uma tarifa zero explícita é válida. Uma tarifa alterada após a reserva impede o despacho. A confirmação do provedor de e-mail não comprova entrega. |
| 1.28 | Configurações → piloto de voz | Validar número e instruções conforme o roteiro de voz. A confirmação humana de disponibilidade continua obrigatória. Evento assinado de falha ou transferência sem confirmação gera tarefa em 30 minutos com vínculo único, responsável elegível e módulo Tarefas ativo. Conferir a conversa quando o vínculo ou a tarefa estiverem indisponíveis. Nenhuma rediscagem automática. |
| 1.29 | Tentativas e custos → Registrar resultado → Resultados | O autor responsável ou a administração informa atendimento, objeção e especialista. Somente a administração confirma o custo final em reais. As estimativas ficam separadas dos valores conferidos. |

O relatório considera o histórico da equipe em todos os serviços. Conta atendimentos registrados ou respostas confirmadas pelo canal. O descadastro ativo fica associado à última tentativa elegível da empresa no mesmo canal. Para cada negociação com vínculo na tentativa, considera apenas o último atendimento nos 30 dias anteriores ao primeiro ganho elegível, excluindo eventos aproximados. A conversão usa atendimentos como denominador. O modelo não demonstra causalidade.

### Antes de liberar

- [x] Versão local 1.29.2 na porta 3220, build 8d985d4. Em 17/12/2026, os roteiros testar-piloto-voz e testar-voz-agente passaram com dados fictícios. A fila e o menu foram medidos em 320, 390, 820, 1024 e 1440 px. O resumo de Resultados foi verificado no aplicativo com um responsável e em componente isolado com vários registros e nomes longos.
- [ ] Comparar tarifas e valores conferidos com demonstrativos dos provedores.
- [ ] Homologar WhatsApp, e-mail e voz com destinos autorizados. Incluir interrupção da fala, equipe disponível e indisponível, transcrição, resumo, retorno e recusa. Registrar evidências conforme o roteiro 172.
