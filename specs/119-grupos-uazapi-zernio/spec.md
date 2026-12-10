# Grupos da Uazapi e módulo Zernio

Documentação escrita após a implementação inicial.

O proprietário controla **Conversas em grupo** por número em Configurações → Módulos → Conexões Uazapi. A opção começa desativada. Ao mudar a opção, o CRM atualiza apenas seu webhook na instância. A recepção confirma também a preferência local e o token da conexão.

Grupos entram na Caixa de entrada quando chega um evento novo. A conversa é identificada pelo JID do grupo na conexão, aparece com o nome disponível no webhook e guarda o autor informado em cada mensagem. Um participante que conversa no privado tem uma conversa individual. A equipe pode responder com texto e mídia pelo mesmo número. Grupos ficam fora do despacho para a Elo, dos leads criados por mensagens e das solicitações de avaliação. Desativar oculta o grupo da lista e da busca, bloqueia envios e preserva o histórico para a próxima ativação. A ativação passa a receber eventos novos, sem importar o histórico anterior do WhatsApp.

O módulo **Zernio** aparece no catálogo e é ativado por organização. A ativação libera as telas de Instagram, Messenger e TikTok e a caixa de outras contas compatíveis. A desativação preserva credenciais, vínculos e conversas. Canais habilitados em instalações antigas por `CHANNELS` e a caixa antiga habilitada por `ZERNIO_INBOX=on` continuam disponíveis por essas configurações.

## Dados e contrato

- Migração aditiva em `uazapi_credentials.groups_enabled` (padrão falso) e `message.group_sender_name` (opcional).
- `POST /api/settings/uazapi` aceita `{ action: "groups", key, enabled }` do proprietário autenticado e da mesma origem.
- DTO de conversa inclui `group`. DTO de mensagem inclui `groupSenderName`.
- O módulo grava `zernio` na tabela `settings_module`. A configuração de cada conta continua usando os endpoints existentes e os webhooks exigem o token de instalação e as validações de assinatura do provedor.

Nas conversas em grupo, o CRM resolve nomes de remetentes e menções pelos perfis da Uazapi e pelos nomes informados nas mensagens recebidas. Identificadores por telefone e LID do mesmo participante podem apontar para o mesmo nome. Se o nome não estiver disponível, o histórico mostra “Participante”.

O compositor de texto permite digitar `@` ou abrir o seletor de participantes. A seleção insere o nome visível e envia uma menção nativa pela conexão do próprio grupo. A lista e o envio respeitam as permissões da conversa.
