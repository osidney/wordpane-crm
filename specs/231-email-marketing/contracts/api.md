# Interfaces de e-mail marketing

## Permissões do módulo

A API interna valida a instalação `email_marketing` da empresa da sessão e o nível `emailMarketing` do perfil. As ações são `createEmailCampaigns`, `editEmailCampaigns`, `sendEmailCampaigns` e `analyzeEmailCampaigns`. Sem permissão para modificar conteúdo, a operação `test` exige `id`, `revision` e `spec` idênticos ao rascunho persistido. As métricas e o histórico exigem permissão de análise. A desativação mantém as rotas públicas de eventos, imagens, rastreio e descadastro para mensagens anteriores.

## Eventos externos do provedor

O integrador envia `POST /api/email-marketing/events` por HTTPS com `Content-Type: application/json` e `Authorization: Bearer <chave>`. A chave de 64 caracteres hexadecimais minúsculos identifica a empresa. A geração em Configurações mostra o valor uma vez. A troca invalida a anterior.

```json
{"id":"8d9a7b9e-ae27-480d-8017-5a222efed216","event":"delivered"}
```

O campo `id` recebe o UUID do cabeçalho `X-WordPane-Delivery` do envio. O adaptador deve validar a origem do evento segundo o provedor, preservar essa correlação e traduzir os eventos. Mapear `delivered` para confirmação, `bounce` para devolução permanente, `complaint` para reclamação e `unsubscribe` para descadastro. Os três últimos bloqueiam o endereço em toda a empresa. Uma entrega tardia não retira o bloqueio. O exemplo usa um UUID fictício.

| Resposta | Significado |
| --- | --- |
| `200` com `{"ok":true}` | Evento processado. A repetição preserva a primeira data de entrega ou descadastro |
| `401` | Chave inválida ou ausente |
| `422` | JSON, UUID ou evento inválido |
| `404` | Envio indisponível para a empresa ou em estado incompatível |

## Links públicos das mensagens

- `GET /api/email-marketing/assets?id=<uuid>` entrega a imagem publicada. O carregamento de novas imagens usa `PUT` autenticado.
- `GET /api/email-marketing/t/<token>?open=1` serve o pixel de abertura. `GET` com `?link=<índice>` redireciona para o destino salvo na variante enviada. A consulta `HEAD` não registra interação.
- `GET` sem parâmetros mostra as preferências. `POST` com formulário `List-Unsubscribe=One-Click` confirma a saída. A mensagem real inclui os cabeçalhos `List-Unsubscribe` e `List-Unsubscribe-Post`. Um pedido de leitura isolado não cancela a inscrição.
- O token individual difere do identificador usado pelo provedor. Tratar URLs individuais e a chave de eventos como informações confidenciais.

## Interfaces internas da tela

As rotas abaixo exigem sessão com acesso ao módulo e verificam a origem nas alterações. A empresa vem da sessão. São interfaces internas da aplicação.

| Rota | Uso |
| --- | --- |
| `/api/email-marketing` | Consultar campanhas, histórico e resultados. Salvar, revisar, lançar, pausar, retomar, duplicar e escolher a versão. Gerenciar modelos, configurações, teste pessoal, DNS e chave |
| `/api/email-marketing/audience` | Listar segmentos, simular filtros, salvar listas e consultar ou registrar evidências e descadastros |
| `/api/email-marketing/journey` | Consultar opções, histórico e fluxos. Salvar ou alternar ativação com revisão |

A revisão vincula especificação, destinatários e remetente à empresa. Se a composição mudar ou outra edição alterar a revisão do rascunho, a confirmação deve falhar até nova conferência.
