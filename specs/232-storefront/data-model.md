# Persistência

A migração 0254 adiciona `shop_catalog_config` e `shop_catalog_item` às conexões existentes. Cada loja mantém metadados de sincronização e autorização. A identidade da variação ou oferta é estável dentro da conexão. A visão `shop_catalog_visible` exige módulo ativo, loja habilitada, item ativo e catálogo atualizado.

A migração 0255 inclui `shop_favorite` por usuário e `shop_share` por oferta preparada. A chave pública difere do identificador do rascunho. A reserva condicional evita envio simultâneo. A mensagem única confirma o envio. Rascunhos não enviados deixam de valer após uma hora e são removidos depois de um dia.

A visão `shop_assisted_purchase` cruza pedidos e envios sem duplicar a receita. Uma função de transição de pagamento aciona as regras existentes de etiquetas. O histórico de produtos e as vendas continuam nas tabelas originais de pedidos.
