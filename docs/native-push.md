# Avisos nativos de mensagens

O servidor aceita notificações móveis pelo Firebase Cloud Messaging (FCM HTTP v1). O recurso fica desligado por padrão e não altera a configuração do navegador.

## Configuração por instalação

1. Em um ambiente de teste HTTPS, use o servidor com a migração `0180_native_push` aplicada pelo processo habitual. O simulador HTTP local não habilita FCM.
2. No projeto Firebase do aplicativo, habilite a API de mensagens. Cadastre os identificadores corretos de Android e iOS. Para iOS associe as credenciais APNs e configure a capacidade de notificações no perfil assinado.
3. Configure somente no servidor o segredo `FCM_SERVICE_ACCOUNT_JSON` com o JSON da conta de serviço autorizada a enviar mensagens no projeto. Preserve as quebras escapadas da chave privada. Não inclua essa credencial no aplicativo, na imagem, nos logs ou no repositório. O projeto deve coincidir com o do cliente.
4. Defina `NATIVE_PUSH=on` e reinicie o serviço. As variáveis seguem o perfil compartilhado de execução do CRM. A disponibilidade indica configuração local, sem consultar o provedor. Para interromper envios, desative a variável e reinicie.
5. A adesão é individual por sessão, com permissão do sistema operacional. Verifique com duas contas de teste que só o destinatário com acesso à conversa recebe o aviso. Teste também conversa restrita, grupos, expiração, troca de usuário, saída e revogação remota. Nenhuma entrega real foi homologada nesta etapa.

## Contrato

- `GET /api/app/push` devolve `available`, `enabled` e, se disponível, `projectId`.
- `POST /api/app/push` usa a sessão da instalação, o cabeçalho Origin do CRM e JSON com `enabled: true`, `platform` (android ou ios), `token` e `projectId`. A renovação do token usa o mesmo contrato. Para desativar envie somente `{"enabled":false}`.
- O servidor cifra o token e mantém apenas uma inscrição por sessão. Na mesma instalação e projeto, um dispositivo que migra de usuário recebe avisos apenas da inscrição mais recente. A remoção da sessão ou do membro apaga a inscrição. Sessões expiradas deixam de ser elegíveis.
- A primeira inclusão de mensagem direta recebida aciona uma tentativa assíncrona após o registro no CRM. São excluídos grupos, histórico marcado sem despacho, testes e conversas arquivadas. A permissão de leitura da caixa e da conversa é reavaliada. As preferências de som e silenciamento da página web estão no armazenamento local do navegador e não são transferidas.
- O conteúdo enviado ao FCM informa o tipo `inbox` e a origem do CRM, com título e corpo genéricos. Não contém nome, telefone, identificador da conversa, texto da mensagem ou link de acesso. O dispositivo recebe a notificação mesmo se o app estiver bloqueado. Avisos já entregues ao provedor podem persistir durante a validade de cinco minutos. Entrega em melhor esforço, sem fila durável ou garantia de reenvio. A caixa é a fonte do histórico.
- O servidor usa OAuth temporário e remove registros quando o FCM confirma `UNREGISTERED`. Para detalhes consulte [Envio HTTP v1](https://firebase.google.com/docs/cloud-messaging/auth-server) e [erros do FCM](https://firebase.google.com/docs/cloud-messaging/error-codes).

## Teste local

`pnpm exec vitest run tests/unit/native-push.test.ts` usa transporte simulado, sem chamadas ao Firebase ou ao banco em execução.
