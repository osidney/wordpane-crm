# Testar o WordPane CRM localmente

O CRM abre em [127.0.0.1:3220](http://127.0.0.1:3220). O [WhatsApp simulado do cliente](http://127.0.0.1:3221) mostra as mensagens enviadas por este ambiente. Use dados fictícios. Os serviços compartilham uma rede Docker isolada, com banco e arquivos próprios. O simulador de cobrança usa os mesmos caminhos de API da Uazapi e do Asaas e aceita um pagamento de demonstração.

## Iniciar pela primeira vez

Na pasta do repositório, com Docker Compose, Node.js 22 ou posterior e OpenSSL 1.1.1 ou posterior instalados, execute os comandos abaixo.

```sh
node scripts/local/preparar.mjs
export SOURCE_COMMIT=$(git rev-parse HEAD)
docker compose --env-file .env.local-test -f docker-compose.local.yml build app
docker compose --env-file .env.local-test -f docker-compose.local.yml up -d --wait
node --env-file=.env.local-test scripts/local/configurar.mjs
```

O arquivo privado `.env.local-test` contém o e-mail em `LOCAL_ADMIN_EMAIL` e a senha em `LOCAL_ADMIN_PASSWORD`. O script de preparação preserva um arquivo existente. Guarde-o junto aos volumes caso queira reutilizar os dados de teste.

## Testar a cobrança com botão

1. Entre no CRM e abra o pipeline. Clique em **Cliente de demonstração** e em **Cobranças da oferta**.
2. A oferta começa com R$ 99,00. Informe um serviço, um vencimento e um documento fictício, como `12345678909`. Escolha Pix, boleto ou cartão.
3. Revise e confirme em **Simular emissão e envio**. Abra o **WhatsApp do cliente** na porta 3221 e atualize a página. O botão **Pagar agora** abre a fatura de demonstração.
4. Clique em **Simular pagamento**. Volte para a cobrança no CRM e atualize a página. O histórico deve exibir a confirmação de recebimento.

Para parar e retomar a mesma instância, use `docker compose --env-file .env.local-test -f docker-compose.local.yml stop` e `docker compose --env-file .env.local-test -f docker-compose.local.yml start`. Os volumes preservam os contatos, as cobranças e o histórico do simulador.
