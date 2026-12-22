# Notificações do navegador

O CRM funciona com esse recurso desligado. Para habilitar, aplique a migração 0181 e configure a origem HTTPS em APP_BASE_URL (localhost ou 127.0.0.1 em desenvolvimento). Gere um par por instalação em terminal privado com `pnpm exec web-push generate-vapid-keys --json`. Guarde o par no gerenciador de segredos.

- PWA_VAPID_PUBLIC_KEY recebe publicKey.
- PWA_VAPID_PRIVATE_KEY recebe privateKey. Mantenha essa chave somente no servidor.
- PWA_VAPID_SUBJECT recebe um contato do operador, por exemplo `mailto:suporte@example.org`.
- PWA_PUSH=on habilita o recurso após reiniciar o serviço. Deixe em branco para suspender o envio.

A inscrição depende de consentimento do usuário e da sessão ativa. A troca das chaves exige nova inscrição. Cada aviso de mensagem direta contém apenas o tipo e o identificador da conversa. O servidor verifica acesso antes do envio, cifra a inscrição no banco e remove inscrições quando o provedor retorna 404 ou 410. O envio é assíncrono, sem garantia de entrega. Em teste, confira com dois usuários de permissões diferentes e valide também a revogação e o encerramento da sessão.

## Onde ativar

Em **Meu perfil → Avisos em segundo plano**, cada pessoa pode ativar ou desativar os avisos desta sessão. Quem tem acesso a Configurações também encontra o controle em **Instalar CRM**. A permissão do navegador por si só não inscreve o dispositivo. Os avisos genéricos são silenciosos. O som de conversa com o CRM aberto continua usando a preferência existente.

## Validação local

Com o CRM de demonstração em http://127.0.0.1:3220, use `node --env-file=.env.local-test scripts/local/testar-pwa.mjs`. A rotina simula o convite de instalação, o modo instalado e a adesão aos avisos. A tela offline usa o service worker real. A reconexão repete somente a navegação, sem armazenar conversas ou reenviar formulários. Instalação pelo sistema operacional e recebimento de notificações com navegador fechado precisam de teste em dispositivos físicos.

Para verificar o tratamento de um evento de push no worker instalado com o Chrome local, rode `node scripts/local/testar-pwa-worker.mjs`. O teste injeta dados fictícios e intercepta a exibição. Para testar as inscrições em um PostgreSQL temporário, use `PWA_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/pwa-postgres.test.ts`. O script lê o esquema da instância de demonstração e não copia os registros. Consulte o [roteiro para aparelhos físicos](pwa-homologacao.md) antes da homologação.

## Categorias e permissões

A migração 0182 conserva mensagens diretas como única opção selecionada inicialmente. Cada membro escolhe em **Meu perfil → Avisos em segundo plano** quais categorias deseja receber em todas as sessões inscritas daquela empresa. A seleção não concede permissão no sistema. O dispositivo ainda precisa estar inscrito e com permissão de notificação.

- **Mensagens diretas** usam o fluxo de entrada da conversa. Grupos não geram este aviso.
- **Novos leads** cobrem entradas recentes no funil visíveis ao membro e ainda não vistas.
- **Tarefas** respeitam o horário de lembrete configurado e os responsáveis.
- **Reuniões** avisam o criador ou, se ausente, o responsável vinculado, com antecedência de 15 minutos.
- **SLA** segue o tempo configurado e direciona o vencimento ao responsável e aos gestores habilitados.

O agendador verifica as quatro últimas categorias a cada 30 segundos, com janela de recuperação de cinco minutos. Uma reserva por sessão e evento evita duplicação entre execuções, com retenção de até 15 dias e limpeza ao cancelar a inscrição. A entrega ao sistema operacional depende de suporte e conectividade. Mensagens diretas levam à conversa. Os demais avisos usam destinos fixos no CRM e não incluem dados do cliente.
