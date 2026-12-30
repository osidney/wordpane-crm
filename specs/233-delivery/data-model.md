# Dados

A migração 0256 preserva as chaves das lojas, sacolas, produtos e pedidos. food_coupon e food_rider são vinculados por organização e loja. A receita do produto continua com tamanhos e grupos. A linha do pedido salva a escolha junto ao valor no momento da compra. O custo integral é opcional e privado.

A referência de crédito é um pedido pago da mesma loja e telefone. O fechamento serializa pelo registro da loja, recalcula o saldo com pedidos não cancelados e mantém a chave de repetição da solicitação. food_event permanece a fonte da linha do tempo. food_cart guarda o tipo de link e os instantes usados na conversão. Os itens são limpos após o vencimento e a referência expira do relatório após 31 dias.
