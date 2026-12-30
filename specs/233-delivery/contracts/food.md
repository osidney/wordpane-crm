# Contratos

- GET /api/conversations/[id]/food aceita shop opcional. POST aceita mode menu, selection com selection, cart com items e expected em centavos ou status/payment com order. A resposta é para composição, sem enviar.
- POST /api/cardapio/[slug] aceita opened, quote, checkout, pix, card e rating. O fechamento exige requestId e expected em centavos. O pagamento usa apenas o id do pedido. Avaliação exige stars de 1 a 5 e feedback opcional de até 600 caracteres.
- /api/bot/cardapio expõe o catálogo publicado e o rascunho autorizado. O pedido e o pagamento são exclusivos do checkout. Consulte docs/openapi.json.
