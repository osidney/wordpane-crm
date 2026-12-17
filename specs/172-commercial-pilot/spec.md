# WordPane CRM · roteiro de validação comercial

Para a evolução da 1.26 à 1.29 e a configuração atual de voz, consulte o [roteiro atualizado](../173-commercial-operations/spec.md).

A 1.25.0 é uma entrega local. As versões seguintes são propostas de planejamento. Usar organizações e destinatários de homologação. Não aproveitar autorizações de teste para contatos comerciais.

| Etapa | Entrega | Critério para avançar | Estado |
| --- | --- | --- | --- |
| 1.24 | Coordenador e nove especialistas | Registrar a intenção e a transferência por perfil, respeitando o canal e a revisão | Implementado localmente. Falta modelo real |
| 1.25 | Coleta por sites e qualificação | Aguardar a coleta, confirmar o orçamento e manter o rascunho para revisão | Testado com Apify e IA simulados |
| 1.25 | Plano por empresa | Salvar e recuperar até 12 etapas em ordem, distinguir permissões e recusar edição concorrente | Testado em PostgreSQL |
| 1.25 | Discagem piloto | Verificar proprietário, destino único, chave, reserva da tentativa, resultado e pós-chamada | Testado com provedor simulado |
| 1.25 | Próxima tarefa | Abrir rascunho com o resumo e a próxima ação apenas para quem lê a conversa | Testado com dados fictícios |
| 1.26 | Fila diária de cadências | Mostrar próximos passos por vendedor, concluir ou pular e interromper ao receber resposta, recusa ou venda | Planejado |
| 1.27 | Execução assistida por canal | Revalidar autorização, janela do canal, limite, custo e duplicidade imediatamente antes de cada envio. Registrar o resultado | Planejado |
| 1.28 | Voz em atendimento | Vincular número e especialista, testar voz ao vivo, interrupção, transferência e fallback com equipe disponível | Planejado |
| 1.29 | Operação monitorada | Homologar canais reais e medir atendimento, objeções, conversão, custos e descadastros por equipe | Planejado |

## Dados e implantação futura

Aplicar as migrações aditivas 0171 e 0172 pelo migrador normal. A primeira guarda o plano em prospect_company, o responsável e uma revisão inteira. PATCH em /api/prospecting/companies/{id}/cadence exige a revisão atual e retorna conflito em caso de concorrência. GET consulta o plano e as permissões atuais. O plano registra trabalho interno e não cria eventos de envio.

A segunda migração registra tentativas no crm_voice_pilot. O proprietário deve ter uma conexão pós-chamada ativa e uma chave de voz autorizada no ElevenLabs. Configurar previamente um número Twilio no ElevenLabs e o agente externo, inclusive sua voz e o destino de transferência se disponível. No servidor, CRM_VOICE_PILOT recebe três valores separados por vírgula, sem espaços, na ordem UUID do conector obtido no fim da URL de webhook, identificador do número no ElevenLabs e destino autorizado no formato internacional com +. Não colocar a chave de API nessa variável. Vazio desabilita a função. O simulador local bloqueia a discagem.

O POST em /api/settings/agent-calls/pilot exige proprietário, mesma origem, conexão ativa e confirmação específica do destino. A tentativa fica registrada antes da solicitação, com intervalo de cinco minutos entre testes. Aceite não confirma atendimento. Em caso de resposta perdida, conferir o provedor antes de uma nova tentativa. A atualização da página consulta o evento pós-chamada pelo identificador da conversa externa quando fornecido. A chamada não solicita gravação Twilio. A retenção de transcrição e as configurações do provedor devem ser revisadas antes da homologação.

Para interromper o piloto, esvaziar CRM_VOICE_PILOT e recriar o serviço. A desativação do conector também impede novas solicitações. Isso não encerra chamadas em andamento. As configurações de produção não fazem parte desta entrega.

## Evidências para homologação

Registrar versão, data, ambiente, responsável, identificador de teste, resultado esperado e observado e decisão de aprovação em cada cenário. Omitir credenciais e dados de clientes. Critérios de bloqueio incluem contato sem autorização, duplicação, acesso entre empresas, perda de histórico e transferência sem a aprovação exigida.
