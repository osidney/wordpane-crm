# Integrações externas de agentes

## Entrada de conhecimento

Em Agentes de IA → Conhecimento → Nova fonte → Conectar fonte externa, o proprietário consulta a origem e revisa o texto. O acesso pode ser da empresa, do departamento ou de um agente. Os dois últimos exigem destino publicado. Os agentes precisam de permissão de conhecimento.

| Origem | O que informar |
|---|---|
| API JSON, ERP via API, n8n | URL pública de leitura HTTPS com GET, token Bearer opcional, caminho da lista e campos separados por vírgulas. Para {"data":{"items":[{"nome":"Papel","saldo":{"disponivel":2}}]}}, use data.items e nome,saldo.disponivel. Campos devem ser escalares. Use o endereço de produção de um fluxo n8n que apenas consulte e devolva JSON. |
| WooCommerce | Endereço principal da loja e chave de leitura no formato ck_…:cs_…. A consulta pagina produtos publicados e visíveis no catálogo, com nome, SKU, preço, estoque e link. Para catálogos extensos, use uma API filtrada. |
| Google Sheets | Compartilhe somente os dados aprovados com a conta de serviço como leitora, habilite a API no projeto Google, selecione a chave JSON local e informe o ID da planilha e o intervalo. Use cabeçalhos na primeira linha do intervalo. |
| Google Drive | Mesma preparação com a API do Drive. Informe o ID de um documento Google, TXT ou CSV. |

A consulta não leva dados da conversa à origem. Endereços de API não aceitam credenciais na URL, parâmetros, portas alternativas nem redirecionamentos. O servidor valida o endereço público na conexão. O cliente recebe uma prévia com um comprovante cifrado, válido por 30 minutos e vinculado à organização. A configuração fica no campo cifrado de agent_knowledge. A listagem retorna apenas o tipo do conector. Uma troca de conexão exige nova prévia.

Cada fonte aceita 30 mil caracteres. A consulta pode ser manual, diária, semanal ou a cada 30 dias. Uma atualização aguarda aprovação e mantém a versão anterior disponível. Rejeitar evita reapresentar automaticamente o mesmo conteúdo. Falhas preservam a versão aprovada e ficam no histórico. Valores e estoque refletem a última versão publicada. Para interromper o uso, revogue o acesso. Para continuar só com o texto, clique em Manter só o texto e salve.

## Saída de eventos

Em Configurações → Integrações e IA → Webhooks, edite os eventos de um destino já existente ou crie outro. As mudanças afetam novas entregas. Testar entrega pede confirmação e enfileira integration.test com data igual a {"test":true} e identificador aleatório. Configure o receptor para separar o teste antes das operações externas. O CRM só envia para destinos ativos e o teste está limitado a seis por minuto por empresa. Em Últimas entregas, revise HTTP, tentativas e situação.

O destino valida a assinatura HMAC-SHA256 do texto formado por x-wordpane-timestamp, um ponto e o corpo bruto, usando o segredo do webhook. Compare com x-wordpane-signature no formato sha256= seguido do hash hexadecimal. Evite duplicidades pelo identificador x-wordpane-delivery. Responda com HTTP 2xx. Após cinco tentativas sem sucesso, a entrega pode ser reenviada pelo painel.

## Limites operacionais

Os conectores de fonte fazem leitura. As ações externas de escrita dependem do sistema receptor configurado no webhook. O CRM não executa comandos arbitrários gerados pelo modelo. A publicação de uma fonte é separada da publicação da equipe.
