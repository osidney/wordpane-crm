# Plataformas de produtos digitais

Configurações → Módulos → Lojas integradas → Produtos digitais cadastra contas Hotmart, Kiwify, Eduzz, Monetizze, Cakto, Perfect Pay e Greenn por webhook autenticado. A página exibe URL, última atividade, compras e número de compras sem vínculo. As credenciais ficam criptografadas. Para Monetizze, selecione JSON. Para a Cakto, ative a assinatura dos eventos. Na Kiwify, use o webhook com token compartilhado e assinatura na URL.

Uma compra é única por conexão e código externo. O identificador do evento protege contra reenvio e a transação evita duplicar estados em caso de concorrência. Compras, pagamento, assinatura e acesso têm campos distintos. Cancelar a assinatura não altera o pagamento de uma compra passada. Links de primeiro acesso, tokens, cartões e dados originais do webhook não são guardados.

O CRM associa a compra a um único contato da mesma empresa quando os identificadores fornecidos e cadastrados são compatíveis. Conflitos e compradores mascarados ficam sem vínculo automático. O vínculo manual por número preserva a escolha do administrador. O aluno identificado pela Eduzz pode ser diferente do comprador, portanto o vínculo da compra usa os dados do comprador.

A Hotmart permite importar um intervalo de até 31 dias pelo histórico de vendas, usando um token temporário da API. O token não é salvo. O histórico complementa a leitura, preservando estados já registrados pelo webhook. Os outros conectores recebem compras pelos eventos da plataforma, incluindo reenvios quando o provedor oferece esse recurso.

A Greenn usa o cabeçalho `X-Webhook-Token` para os webhooks de produto `saleUpdated` e `contractUpdated`. Atualizações de contrato não alteram o pagamento de cobranças anteriores.
