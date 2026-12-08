# Compra digital na conversa

1. Com Lojas integradas ativo, selecione Produtos digitais e confirme as plataformas. Salve uma conexão de teste e confira a URL e o estado inicial.
2. Envie um evento autenticado de compra. A conversa do cliente deve exibir produto, pagamento e acesso como não informado quando ausente.
3. Reenvie o evento e depois envie um reembolso. Deve existir uma compra com estado atualizado, sem registro duplicado.
4. Envie o cancelamento de uma assinatura sem compra nova. O cartão de uma compra anterior vinculada à assinatura deve manter o estado do pagamento.
5. Envie um pedido com dois identificadores que apontam para contatos diferentes. A compra fica sem vínculo até a confirmação de um administrador.
6. Teste assinatura inválida e módulo desativado. Nenhuma alteração na compra deve resultar desses eventos.

7. Na Greenn, confirme que `saleUpdated` com token correto cria a compra e que `contractUpdated` cancelado mantém o pagamento da cobrança original.
