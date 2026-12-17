# Coordenação de atendimento e prospecção

## Roteiro local de revisão da 1.24.0

Em Agentes de IA, instale a equipe Desenvolvimento comercial no rascunho. Revise os objetivos, permissões e vínculos de Atlas, Sofia, Gabriel, Helena, Lucas, Caio, Marina, Clara e Rafael. A biblioteca oferece especializações e exemplos. O acesso efetivo a fontes e operações depende das permissões concedidas. A seleção de uma equipe não conecta canais.

Em Canais e regras, habilite Coordenação por intenção no rascunho. Comece em Observação. A configuração é opcional e permanece desligada em equipes anteriores. O padrão sugerido é confiança mínima de 80% e até seis mensagens anteriores. A confiança é estimada pelo modelo e não representa acurácia medida. A classificação usa o provedor configurado e pode consumir créditos.

1. No Laboratório, teste com IA mensagens sobre indisponibilidade de site, contratação de hospedagem e resposta a uma abordagem. Use especialistas com funções distintas e regras elegíveis para o canal, horário e etapa. O laboratório recebe apenas o histórico simulado.
2. Confira o destino e o motivo. Em conversa real a classificação considera o texto atual e as transcrições disponíveis, em ordem, além da etapa e do funil. Para incluir histórico anterior, todos os candidatos precisam de acesso ao histórico. Vale o menor limite de contexto configurado.
3. Verifique pedido de atendente, fluxo explícito, canal humano e transferência com aprovação. O coordenador não autoriza ações. A seleção por IA em uma conversa já atendida usa vínculos configurados. Regras explícitas continuam prioritárias. Em dúvida ou falha do classificador o modo Automático direciona à equipe.
4. Em Prospecção, selecione até 25 empresas para qualificar com um especialista publicado, serviço e responsável. Use enriquecimento antes da análise se precisar de novas fontes. O especialista também pode ser indicado na busca. O rascunho exige revisão e não dispara contato por conta própria.
5. Para homologação posterior como proprietário, abra Configurações → Integrações e IA → Conexões. Configure o ID de agente externo e o segredo do webhook do ElevenLabs. O conector inicia desligado. No provedor, selecione post_call_transcription e configure a análise com interesse, objecoes, pontos_de_atencao e proxima_acao. Os campos ausentes não são inferidos. Eventos assinados são deduplicados e o conteúdo é cifrado. Confira a conversa em Integrações. Quando o vínculo não é único, consulte a área de conexões.
6. Valide com números de teste autorizados antes de liberar canais reais. A etapa de telefonia cobre a importação pós-chamada. Provisionamento de número, áudio em tempo real, transferência de chamada e discagem pelo CRM estão fora desta entrega.

As migrações 0169 e 0170 são aditivas. Para interromper a classificação, desabilite o coordenador e publique a revisão da equipe. Desligue o conector de voz separadamente para interromper novas entradas.
