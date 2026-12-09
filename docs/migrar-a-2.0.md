# Migrar o agente para a versão 2.0

O CRM cuida da caixa de entrada, do pipeline, da agenda, da configuração do agente e do Laboratório. Um serviço separado responde às conversas. Você pode usar a [Elo](https://github.com/kevinrivm/nea-agent), agente baseada no projeto Nea, ou outro agente compatível com a API.

| Instalação anterior | Como atualizar |
|---|---|
| Agente incluído no CRM | Implante a Elo junto ao CRM, configure a conexão e ative o atendimento na tela Agente. A configuração da empresa e a base de conhecimento já estão no CRM. |
| Nea 1.x recebendo o webhook | A integração anterior por `/api/bot/*` continua disponível. Para que o CRM encaminhe as mensagens ao agente, atualize o Nea, conecte os serviços e transfira o webhook para o CRM. |
| Agente próprio | Consulte o contrato da API. O agente pode receber mensagens do CRM e usar o proxy `/api/bot/llm` com a chave configurada pela empresa. |

<a id="el-par-crm--nea"></a>

## Conectar o CRM à Elo

Os serviços compartilham o PostgreSQL. A Elo usa o próprio esquema, `nea`. O CRM recebe os eventos dos canais, reúne as mensagens do cliente e envia ao agente uma solicitação assinada com `BOT_API_KEY`. O agente responde pelas rotas `/api/bot/*`.

Em **Configurações → IA**, informe o provedor, a chave e o modelo. A Elo pode usar essa configuração por meio do CRM ou um provedor próprio com `LLM_API_KEY`.

### Docker Compose

Gere uma chave com `openssl rand -hex 32` ou use a chave gerada por `pnpm init-env`. Configure `BOT_API_KEY` no ambiente. O Compose define os endereços de entrega e de verificação da Elo na rede interna. Para iniciar os serviços, execute `docker compose up -d`. Para atendimento somente pela equipe, deixe `BRAIN_DISPATCH_URL` e `BRAIN_HEALTH_URL` vazias.

### Dokploy ou Coolify

Adicione o serviço da Elo à rede interna do projeto. O exemplo da versão 2.0 usa a imagem `ghcr.io/kevinrivm/nea-agent:2.0.0` na porta interna 8000.

| Variável da Elo | Valor |
|---|---|
| `CRM_BASE_URL` | URL interna do serviço do CRM, como `http://app:3000` |
| `CRM_BOT_API_KEY` | Mesmo valor de `BOT_API_KEY` do CRM |
| `DATABASE_URL` | Conexão com o banco usado pelo CRM |
| `DATABASE_SCHEMA` | `nea` |
| `LLM_MODEL` | Modelo de reserva opcional. Sem chave própria, a Elo usa o modelo configurado no CRM. |

No CRM, aponte `BRAIN_DISPATCH_URL` para o endpoint de entrega do agente e `BRAIN_HEALTH_URL` para o de saúde. Confira os caminhos no Compose do projeto e faça uma nova implantação para aplicar as variáveis.

### Render, Fly e Railway

O arquivo `render.yaml` inclui o serviço da agente. As configurações de Fly e Railway descrevem como conectar o agente como um segundo serviço na rede privada.

## Ativar o atendimento

Abra **Agente** e confira quem responde. Para ativar o atendimento automático, o agente precisa responder à verificação de saúde. Com o agente desativado, a equipe atende pela caixa de entrada. Se o agente já recebia mensagens antes da versão 2.0, confira o interruptor após a atualização.

## Recuperar o webhook do Nea 1.x

Em **Configurações → WhatsApp**, use **Registrar na Meta** para conferir a configuração. Se outra URL receber os eventos da conta, o CRM mostra o destino atual. **Recuperar webhook** transfere o recebimento para o CRM após sua confirmação. A partir desse momento, o destino anterior deixa de receber as mensagens. Durante a transição, o Nea 2.0 responde com 503 para que a Meta tente novamente. Seu endpoint de saúde mostra o horário em `webhookDeMeta.ultimoEn`.

## Contrato e compatibilidade

Consulte as rotas, os webhooks e os exemplos de assinatura no [contrato OpenAPI](openapi.json), também disponível em `GET /api/bot/openapi.json`. A integração aceita campos adicionais. A remoção ou renomeação de campos exige uma nova versão principal. Os testes de contrato verificam os corpos de mensagem e as assinaturas nos dois serviços.

A versão 2.0 inclui anúncio de origem, arquivos, localização, contatos, identificação de conversas de teste, ferramentas do agente, estágios disponíveis no pipeline e proxy para o modelo de IA. Para variáveis antigas de webhook, entrega e tentativas que o Nea deixou de usar, consulte o [histórico do Nea](https://github.com/kevinrivm/nea-agent/blob/main/CHANGELOG.md).
