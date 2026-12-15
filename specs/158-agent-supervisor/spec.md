# 1.10.0 · Supervisor de IA

Em **Agentes de IA → Supervisor**, o proprietário acompanha a qualidade do atendimento e abre **Auditoria automática**. As análises manuais continuam em **Resultados**, com até cinco decisões por lote.

## Ativação e custos

A auditoria começa desligada. Publique a equipe antes de escolher os agentes e canais elegíveis. Canais humanos e conversas de teste ficam fora da fila. A amostra é determinística por organização e turno. Apenas novas transições elegíveis entram na fila. Desligar interrompe novas reservas, preservando o histórico. Uma chamada iniciada pode terminar.

O teto em reais usa o custo informado por avaliação. O cálculo reserva a estimativa antes de chamar o provedor e inclui tentativas, inclusive falhas. Ele não mede a fatura efetiva do provedor. A contagem diária da fila usa UTC. O processamento retoma trabalhos interrompidos e faz até quatro tentativas. As análises manuais usam o limite de requisições e ficam fora desse orçamento automático.

## Evidências e intervenção

A revisão usa as instruções do perfil publicado no momento da decisão. Para novas respostas, o motor registra a versão enviada e conserva, cifrados, os trechos consultados de documentos, catálogo e base compartilhada quando disponíveis. Quando falta o texto efetivo de um envio antigo, o relatório aponta a limitação. Uma classificação gerada por modelo exige conferência humana.

Um parecer grave gera alerta de acesso restrito à conversa. A opção de pausa é independente e começa desligada. Dispensar um alerta não libera o atendimento. O proprietário registra uma justificativa na resolução e as demais pausas continuam válidas. Encaminhar a recomendação ao Laboratório cria um item revisável por turno. Alterar o agente exige revisão e publicação próprias.

## Relatórios

A data seleciona o dia da decisão ou sete dias até a data indicada, no fuso da empresa. A cobertura relaciona decisões auditadas e decisões elegíveis no recorte. As transferências contam o estado humano. A reincidência conta cada avaliação de risco médio ou alto além da primeira na mesma conversa no período. O tempo médio considera os casos resolvidos, desde o parecer até a resolução. Os relatórios ficam no CRM, sem envio externo.

## Operação local

Aplicar as migrações 0156 e 0157 antes de iniciar a aplicação. Executar o piloto com PostgreSQL descartável usando `node scripts/agent-pilot.mjs`. Para interromper as auditorias, desligar a configuração, revisar pausas abertas e manter o histórico. Preservar backup antes de trocar a versão.
