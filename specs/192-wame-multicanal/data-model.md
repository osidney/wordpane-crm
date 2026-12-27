# Dados e isolamento

- `0234_wame_channels.sql` estende `crm_contact_connection` para chaves `<canal>:wame-<instância local>`. Canais nativos preservam as respectivas chaves.
- `0235_wame_instances.sql` cria `crm_wame_instance`. A empresa controla nome, estado de bloqueio, estado do telefone, diagnóstico do webhook, canais habilitados e data da última mensagem por canal. O UUID local identifica a conexão no CRM. A empresa não pode reutilizar um nome ativo.
- A chave e o token da URL ficam juntos em um valor cifrado pelo mecanismo do CRM. Uma impressão HMAC evita cadastro concorrente da mesma chave. A busca pelo webhook usa apenas a impressão do token aleatório. Ao remover uma instância, o CRM apaga o segredo, o sufixo, o vínculo do webhook e a seleção. A impressão continua reservada à mesma empresa para preservar isolamento e permissões.
- O contato usa `wame:<uuid>:<canal>:<remetente>`. O ID externo de mensagem é composto pelo mesmo prefixo e o ID do provedor. Telegram inclui também o ID da conversa porque a numeração é local ao chat. A fila guarda apenas dados normalizados. A confirmação por canal usa o maior horário das mensagens novas gravadas.
- Mensagens que já entraram pela integração nativa ou pela WAME são reconhecidas na outra integração pelo mesmo ID, remetente, empresa e canal. Provedores simultâneos com IDs diferentes não oferecem essa garantia.
