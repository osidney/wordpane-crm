# Contexto e eventos de agentes

Uma transferência pode compartilhar objetivo, fatos, pendências e próximo passo quando o especialista tem autorização. O CRM revalida o contexto aprovado antes da execução. Resumos antigos continuam legíveis. A orientação de etapas limita destinos aos próximos estágios abertos. O servidor continua responsável pelas permissões e pelos critérios. Uma sugestão ou uma simulação não constitui execução.

## Contrato de saída

Em instalações com API_V1 habilitada, use os webhooks de integração existentes e selecione os eventos desejados. A migração 0167 não altera inscrições. O formato do envelope, assinatura HTTPS e política de novas tentativas seguem os demais eventos. Deduplicar por evento e identificador do registro.

- agent.replied usa o ID do turno e envia conversationId, agentId, mode e sentAt ao entrar em sent em auto ou copilot. Indica envio registrado. A confirmação de leitura ou entrega ao destinatário é separada.
- agent.stage_changed usa o ID do evento de etapa e envia leadId, agentId, previousStageId, stageId e occurredAt para um movimento efetivo com identificação de agente.

A fila é escrita na mesma transação e somente para inscrições ativas da organização. Não enviar conteúdo de mensagem, nome, documento ou credencial. O consumidor externo é responsável por suas próprias ações. Os eventos não habilitam ferramentas de escrita nos módulos.

## Verificação

Executar scripts/local/testar-eventos-agente.sql em banco isolado, com rollback. Validar contexto com agent-brief e stage-guidance, acesso aos módulos com business-shortcuts e aprovação com agent-manual-review. Ver também specs 168 e 169.
