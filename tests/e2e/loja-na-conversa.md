# Validação da Loja na conversa

1. Use somente um PostgreSQL 16 descartável em 127.0.0.1, com banco e usuário `wp_shares_agent`. Defina `DATABASE_URL` desse banco no terminal isolado. Execute os comandos abaixo na raiz do projeto com as dependências instaladas.

   ```sh
   MIGRATIONS_DIR=./drizzle node scripts/migrate.mjs
   pnpm exec esbuild scripts/e2e-shop-assistance.ts --bundle --format=cjs --platform=node --packages=external --outfile=.local-test/shop-check.cjs --alias:@=./src
   node .local-test/shop-check.cjs
   ```

   Descarte o banco ao terminar. O roteiro gera organizações, mensagens e pedidos fictícios.
2. Verifique a rejeição do acesso cruzado, o bloqueio de preço ou estoque alterado, a concorrência entre envios e a liberação da reserva depois de rejeição definitiva.
3. Confira que uma prévia não conta como clique e que um link enviado abre somente o endereço gravado. Confira o vínculo com o funil e o efeito de um pagamento e seu reembolso. Revogue a autorização de IA e confira o bloqueio de uma recomendação antiga.
4. No navegador de testes com canal simulado, use `/produto`, filtre uma loja e alterne entre produtos, ofertas e pedidos. Teste favoritos, variação, [resumo e rastreio do pedido](us-shop-orders-conversation-dialog.md) e orientação de acesso. Troque de conversa, volte e confira o rascunho. Remova o produto antes do envio e confirme a ausência de venda registrada.
5. Simule sucesso e recusa no canal. Somente o sucesso libera o vínculo ao funil. Crie uma negociação e associe outro envio a uma existente. Compare a aba de lojas em Resultados com os dados dos testes e confira o retorno à conversa.
6. Repita em 320 px e desktop. Verifique o fechamento com Escape, a rolagem e o foco no celular. Teste também o módulo desligado e a primeira conexão sem produtos.
