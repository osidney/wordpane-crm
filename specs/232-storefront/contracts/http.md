# Rotas da loja

As rotas internas exigem sessão da organização. As alterações nas configurações e no catálogo validam a origem da requisição. Credenciais ficam fora das respostas.

| Rota | Operações |
| --- | --- |
| `/api/settings/shop-catalog` | GET lista as conexões. PATCH recebe `connectionId`, `enabled`, `aiEnabled` opcional e credenciais opcionais do produtor. POST recebe `connectionId` para atualizar |
| `/api/conversations/[id]/shop-orders` | Pedidos do contato e vínculo manual com um pedido da loja |
| `/api/conversations/[id]/shop-catalog` | GET aceita `kind`, `query`, `connection`, `provider`, `sort` e `page`. POST aceita `favorite` com item e estado, `prepare` com item ou `link` com compartilhamento e negociação. Negociação nula cria uma nova |
| `/api/conversations/[id]/messages` | POST recebe `shopShareId` opcional junto do texto. Retorna esse identificador apenas quando confirmado |
| `/loja/p/[key]` | GET público com chave aleatória. Redireciona para o destino armazenado e ainda habilitado. Chaves inválidas ou indisponíveis retornam 404 |

Uma seleção inválida ou desatualizada não permite concluir o envio. Respostas privadas não devem ser compartilhadas por cache. Links diretos de anúncio não passam pelo redirecionamento.
