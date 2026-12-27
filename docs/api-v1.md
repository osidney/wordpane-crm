# API pública e MCP do WordPane CRM

Use a API para integrar o CRM a sistemas da empresa e fluxos do n8n. Para um assistente de IA consultar o funil, preparar propostas ou testar o agente de atendimento, conecte-o pelo protocolo MCP. As duas interfaces verificam as permissões da pessoa que autorizou a integração.

[Contrato OpenAPI](../src/server/api-v1/openapi.json) · [Ferramentas do MCP](#ferramentas-do-mcp) · [Plugin do Claude Code](#plugin-do-claude-code) · [Webhooks](#webhooks)

## Primeira conexão

1. No ambiente do servidor, defina `API_V1=on` e configure `APP_BASE_URL` com a origem HTTPS da instalação. Recrie o serviço do aplicativo para aplicar as variáveis. A API, o MCP e o OAuth ficam desativados por padrão.
2. Em **Configurações → Integrações → API**, crie uma chave com nome, prazo de validade e acesso apenas aos módulos necessários. Copie o valor completo enquanto estiver disponível. O painel exibe apenas o prefixo e os quatro últimos caracteres após a criação.
3. Guarde a chave no gerenciador de segredos da integração. Nos exemplos a seguir, ela já está disponível na variável de ambiente `WORDPANECRM_API_KEY`. Substitua o domínio de exemplo pelo endereço do seu CRM.
4. Consulte `/me` e confira a empresa e o acesso antes de buscar dados ou gravar alterações.

```bash
export WORDPANECRM_URL="https://crm.exemplo.com.br"

curl --fail-with-body --silent --show-error "$WORDPANECRM_URL/api/v1/me" \
  -H "Authorization: Bearer $WORDPANECRM_API_KEY"
```

Toda chamada autenticada usa o cabeçalho `Authorization`. O cookie da interface web não autentica uma integração. Com a API habilitada, o contrato também fica disponível em `/api/v1/openapi.json`.

### Buscar contatos e registrar uma nota

A consulta exige leitura de Contatos. Para adicionar uma nota interna, conceda operação na Caixa de entrada e informe o identificador de uma conversa autorizada em `CONVERSA_ID`. A nota fica disponível para a equipe.

```bash
curl --fail-with-body --silent --show-error --get "$WORDPANECRM_URL/api/v1/contacts" \
  --data-urlencode "q=Padaria" \
  -H "Authorization: Bearer $WORDPANECRM_API_KEY"

curl --fail-with-body --silent --show-error \
  "$WORDPANECRM_URL/api/v1/conversations/${CONVERSA_ID:?Defina CONVERSA_ID}/notes" \
  -H "Authorization: Bearer $WORDPANECRM_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"texto":"O cliente pediu uma proposta para a segunda unidade."}'
```

## Acessos e operações

A credencial está vinculada à empresa e ao acesso atual de quem a autorizou. Se a pessoa sair da equipe, a credencial perde validade. O CRM aplica também as restrições de módulos e visibilidade. Em **Atividade**, acompanhe o uso da integração e as entregas dos últimos 30 dias.

| Área | Rotas relativas a `/api/v1` | Comportamento |
| --- | --- | --- |
| Contatos | `GET/POST /contacts`, `GET/PATCH /contacts/{id}` | Criar um contato também exige permissão de operação em Funis de vendas. |
| Funis de vendas | `GET /pipeline/stages`, `PATCH /leads/{id}` | Consulte os identificadores das etapas antes de mover a negociação. |
| Caixa de entrada | `GET /conversations`, `GET/POST /conversations/{id}/notes`, `GET/POST /conversations/{id}/messages` | O envio ao cliente exige permissão adicional `send`, respeita a janela do WhatsApp e pausa a IA da conversa como uma resposta humana. |
| Agenda | `GET/POST /bookings` | Consulte e crie agendamentos com a Agenda habilitada. |
| Tarefas | `GET/POST /tasks` | A tarefa fica atribuída à pessoa que autorizou a integração. Repita o mesmo `requestId` ao tentar novamente a mesma criação. |
| Prospecção | `GET /prospecting` | Consulte empresas já cadastradas. |
| Propostas | `GET/POST /proposals` | A criação gera um rascunho para revisão. Publicar e cobrar são etapas separadas. |

Autorizações antigas podem exigir reconexão para incluir Tarefas, Prospecção e Propostas. Acesso de leitura (`read`), operação (`operate`), envio (`send`) e configuração (`configure`) são distintos. A configuração administrativa exige um perfil habilitado para administrar o CRM.

## Configuração do agente

Com acesso administrativo, consulte primeiro `GET /api/v1/agent/readiness`. A resposta indica pendências, telas da instalação e links para os provedores envolvidos.

| Recurso | Rotas relativas a `/api/v1` |
| --- | --- |
| Instruções, tom e encaminhamento | `GET/PUT /agent/profile` |
| Aplicar uma função predefinida | `POST /agent/preset` |
| Simular um atendimento | `POST /agent/simulate` |
| Base de conhecimento | `/knowledge`, `/knowledge/{id}`, `/knowledge/size` |
| Horários e disponibilidade, com `AGENDA=on` | `/calendar/settings`, `/calendar/availability` |
| Etapas do funil | `POST /pipeline/stages`, `PATCH/DELETE /pipeline/stages/{id}` |
| Respostas rápidas | `/quick-replies`, `/quick-replies/{id}` |
| Agente externo conectado | `GET /brain` |
| Configuração do provedor de IA | `GET/PUT /ai` |

O servidor recebe a conexão do agente externo por `BRAIN_DISPATCH_URL` e `BOT_API_KEY`. A consulta de configuração do provedor não revela a chave gravada.

### Testar o atendimento sem enviar mensagens

A simulação usa o fluxo do Laboratório. O agente recebe uma conversa de teste, sem envio de mensagem ao cliente nem sincronização de agendamento com o conector externo. O provedor de IA pode cobrar pelo processamento. Envie um corpo como este para `POST /api/v1/agent/simulate`.

```json
{
  "contactName": "Cliente de teste",
  "turns": ["Vocês atendem no sábado?", "Quais horários estão disponíveis?"]
}
```

Envie de 1 a 10 mensagens em `turns` e, se necessário, o contexto em `history`. Confira `replies`, `actions` e `error` em cada turno. Depois de uma transferência humana, os próximos turnos aparecem com `skipped: "handoff"`. Execute uma simulação por vez, até 10 por minuto por empresa.

## Conectar um assistente pelo MCP

Em **Configurações → Integrações → MCP e IA**, copie o endereço do servidor, por exemplo `https://crm.exemplo.com.br/api/v1/mcp`. Cadastre esse endereço no cliente MCP. A conexão aceita chave de API ou OAuth.

### OAuth

Ao conectar, confira a empresa, o aplicativo, o endereço de retorno, os módulos e o nível de acesso. A autorização permite leitura, operação ou configuração, conforme o perfil. O escopo de envio de mensagens não está disponível por OAuth. Você pode desconectar o aplicativo no mesmo painel.

A instalação fornece a descoberta de recursos em `/.well-known/oauth-protected-resource/api/v1/mcp` e a do servidor de autorização em `/.well-known/oauth-authorization-server`. O registro é feito em `POST /api/oauth/register`. O fluxo usa `/oauth/authorize` com PKCE S256, `POST /api/oauth/token` e `POST /api/oauth/revoke`.

O código de uso único vale por 10 minutos, o acesso por uma hora e a renovação por 30 dias. Guarde o novo token a cada renovação. Reutilizar o token anterior invalida a conexão.

### Plugin do Claude Code

O [plugin `wordpanecrm`](../plugin/wordpanecrm/) inclui os guias de [configuração](../plugin/wordpanecrm/skills/configurar-wordpanecrm/SKILL.md) e [teste do agente](../plugin/wordpanecrm/skills/probar-agente/SKILL.md). O [arquivo de conexão](../plugin/wordpanecrm/.mcp.json) lê as variáveis do ambiente onde o cliente MCP é executado.

| Variável | Conteúdo |
| --- | --- |
| `WORDPANECRM_MCP_URL` | Endereço completo do servidor, incluindo `/api/v1/mcp`. |
| `WORDPANECRM_API_KEY` | Chave do CRM com os acessos necessários. |

Se usava a versão anterior do plugin, atualize o diretório para `plugin/wordpanecrm` e renomeie as variáveis `VOCERO_MCP_URL` e `VOCERO_API_KEY` no gerenciador de segredos. Mantenha os valores da instalação. Reinicie o cliente, valide a empresa com `whoami` e confira as operações disponíveis com `tools/list`.

### Ferramentas do MCP

O servidor filtra `tools/list` de acordo com o acesso concedido. As ferramentas usam as regras da API v1. O MCP não oferece envio de mensagens ao cliente. Para esse fim, use a rota de mensagens da API com uma chave autorizada.

| Finalidade | Ferramentas |
| --- | --- |
| Empresa e contatos | `whoami`, `search_contacts`, `get_contact`, `create_contact`, `update_contact` |
| Conversas | `list_conversations`, `read_conversation`, `list_notes`, `add_note` |
| Vendas | `list_pipeline_stages`, `move_lead`, `list_prospect_companies`, `list_proposals`, `create_proposal_draft` |
| Agenda e tarefas | `list_bookings`, `book_appointment`, `block_time`, `list_tasks`, `create_task` |
| Agente | `get_setup_status`, `get_agent_config`, `update_agent_config`, `load_role`, `simulate_conversation` (até três turnos), `get_brain`, `get_ai_status`, `save_ai_key` |
| Conhecimento | `list_knowledge`, `get_knowledge_size`, `add_knowledge`, `update_knowledge`, `delete_knowledge` |
| Disponibilidade | `get_calendar_settings`, `update_calendar_settings`, `check_availability` |
| Configuração do funil | `create_pipeline_stage`, `update_pipeline_stage`, `delete_pipeline_stage` |
| Respostas rápidas | `list_quick_replies`, `create_quick_reply`, `update_quick_reply`, `delete_quick_reply` |

Os prompts `configurar_wordpane` e `probar_agente` orientam a configuração e os testes. O método `prompts/get` também aceita o nome `configurar_wordpanecrm`. O transporte é HTTP sem estado. Cada `POST /api/v1/mcp` contém uma mensagem JSON-RPC, com resposta JSON. O servidor não mantém sessão MCP nem fluxo SSE, e o método GET recebe HTTP 405. As versões de protocolo aceitas estão no [servidor MCP](../src/server/mcp/servidor.ts).

## Webhooks

**Entrada de formulários.** Em **Webhooks → Configurar formulários e webhooks**, selecione o funil e mapeie os dados do formulário para o cadastro.

**Eventos de saída.** Configure um destino HTTPS e selecione `contact.created`, `lead.stage_changed` ou `proposal.accepted`. Cada entrega contém `id`, `event`, `recordId`, `occurredAt` e `data`.

1. Preserve os bytes do corpo e confira a idade de `X-WordPane-Timestamp`.
2. Valide `X-WordPane-Signature` com HMAC-SHA256 sobre `X-WordPane-Timestamp + "." + corpo original`. O cabeçalho usa `sha256=<hex>`. Compare a assinatura em tempo constante.
3. Descarte entregas repetidas usando `X-WordPane-Delivery`. Responda com HTTP 2xx após aceitar o evento. O CRM agenda novas tentativas em caso de falha. Você também pode reenviar pela guia Webhooks depois de esgotar as tentativas automáticas.

## Diagnóstico

| Resposta | O que verificar |
| --- | --- |
| 401 | Confira o cabeçalho de autorização, a validade da credencial e o vínculo do usuário. |
| 403 | Reveja o acesso ao módulo, a operação solicitada e as permissões de quem autorizou. |
| 404 | Confira o domínio, a rota, `API_V1` e o módulo correspondente. |
| 409 na simulação | Verifique a conexão do agente e aguarde se já houver um teste em andamento. |
| 429 | Respeite `Retry-After`. O limite geral é de 120 chamadas por minuto por credencial, com 20 envios por minuto e 30 falhas de autenticação por minuto por IP. |

A implementação está em [API v1](../src/server/api-v1/), [operações da API e da interface](../src/server/http/), [MCP](../src/server/mcp/) e [OAuth](../src/server/oauth/). Consulte também a [especificação 069](../specs/069-api-mcp/spec.md) e as tabelas `api_key`, `oauth_client`, `oauth_grant` e `oauth_token` da migração `0027_api_v1_mcp`.

Em ambiente isolado, execute os testes unitários da API e dos conectores. O teste de ponta a ponta usa uma instalação de teste em execução.

```bash
pnpm exec vitest run tests/unit/api-v1.test.ts tests/unit/mcp.test.ts tests/unit/oauth.test.ts
pnpm test:e2e:api-mcp
```
