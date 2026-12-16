# Plano de integração

Aplicar 0165 antes de iniciar a nova imagem. Os campos existentes em lead mantêm a ação mais próxima para preservar o quadro, os relatórios por negociação e os clientes antigos. lead_pending_action guarda as demais e lead_open_action unifica leituras da Agenda, compromissos e avisos. Sem cópia inicial de dados.

O PUT aceita target opcional com current por padrão, new para inclusão ou UUID de outra ação. O identificador vale na versão lida. Bloquear a negociação por empresa e versão, ordenar por prazo, carregar o estado dos avisos ao promover uma ação, gravar o histórico e confirmar em uma transação. Devolver conflito quando a versão mudar.

Reusar ChatAgenda, ScheduledNotes e a autorização do servidor. Não criar outro mecanismo de envio. Manter dados isolados por empresa e aplicar o escopo de contatos e conversas. Não reverter a imagem com ações adicionais ativas sem reconciliá-las, pois versões antigas só reconhecem a primeira.
