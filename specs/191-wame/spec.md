# WAME no WhatsApp do WordPane CRM

## Primeira entrega · consulta da instância

Em Configurações → WhatsApp, quem administra o CRM pode consultar uma chave própria por **Verificar WAME**. A opção é habilitada por instalação com `WAME_DIAGNOSTIC_ENABLED=true`. Por padrão fica desligada. É independente da autorização de uso de outros provedores. A tela usa o diálogo do CRM e deixa claro que a consulta não ativa mensagens.

A rota interna `POST /api/settings/whatsapp/test/wame` exige sessão, acesso às configurações e perfil de proprietário ou administrador. Limite por organização e usuário de seis consultas por minuto por processo. Somente uma chave simples em JSON. O servidor chama o [GET da instância](https://wame.api.br/docs/api) com HTTPS, destino fixo, sem redirecionamento nem cache e limite de oito segundos.

A resposta pública do CRM contém somente conexão do telefone, bloqueio e estado do webhook. Um webhook ativo pode estar apontado a outro sistema. O campo ausente é exibido como desconhecido. O telefone conectado não comprova a modalidade oficial. A chave é descartada após a consulta e não entra em parâmetros da URL do CRM, banco, erro público ou histórico. O provedor exige a chave no caminho da requisição externa. Configurar proxies e ferramentas de observabilidade para excluir esse destino de logs com URLs completas.

## Ativação futura

1. **Conta própria.** O cliente contrata e paga a WAME. Validar em homologação a modalidade WhatsApp Cloud API, o mecanismo de autenticação dos eventos, a existência de um webhook anterior e o comportamento em instâncias multicanal. Confirmar o número e o CRM de destino antes de gravar um vínculo. Não substituir webhooks nem desconectar outros provedores sem autorização.
2. **WordPane gerenciado.** O [programa de parceiros](https://wame.api.br/whatsapp-api-para-crm-e-saas) requer adesão e acesso à API administrativa. A área de clientes deve criar e associar uma instância ao CRM escolhido após confirmação do pedido. Usar operação idempotente e guardar a identidade da instalação, modalidade e conta. A credencial de parceiro deve permanecer na plataforma. Suspender e reativar somente instâncias gerenciadas. Excluir em fluxo separado com confirmação. Cancelar um plano WordPane nunca cancela a assinatura particular do cliente.
3. **Canais e agentes.** Cifrar a chave individual, identificar a origem por instalação, conexão e canal, validar os [eventos](https://wame.api.br/docs/webhooks), remover identificadores secretos antes de gravar e deduplicar por ID de mensagem. Respeitar permissões, consentimento, janela de atendimento e modelos aprovados. Homologar texto, mídia e confirmações no número de teste sem reenvio por outro provedor. Reutilizar conversa, contato, origem, funil e indicadores atuais. Avaliar o [MCP](https://wame.api.br/mcp) por instância somente depois das regras de autorização e auditoria no CRM.

## Aceite

Os testes cobrem o serviço, autorização da rota, estados disponíveis, erros e limite de consultas. O roteiro visual está em `tests/e2e/experiencia-5.md`. A consulta não gera cobrança local, provisionamento, alteração do webhook, mensagens nem mudança de provedores.
