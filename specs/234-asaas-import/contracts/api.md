# API interna

`/api/asaas/assinaturas/importar` requer sessão, integração Asaas habilitada e operação no Financeiro. A organização vem da sessão. As respostas de sucesso são privadas sem cache. Tipos em `src/lib/asaas-import.ts`.

- `GET ?offset=0` devolve `ImportPreview` com os itens da consulta, ambiente, sinalização do simulador, permissão de vínculo, alertas e próximo deslocamento. Use `hasMore` e `nextOffset`. Adicionar `invoiceNumber` pesquisa uma página de cobranças pelo número exato, desconsiderando zeros à esquerda.
- `GET ?search=texto` recebe de 2 a 120 caracteres e devolve até 30 contatos permitidos com telefone mascarado. `GET ?history=1` devolve os dez últimos lotes do ambiente ativo.
- `POST` recebe `environment` e de 1 a 100 `items` únicos, cada um com `id`, `customer`, `description`, `value` em reais, `cycle`, `status`, `nextDueDate` e `contactId` ou nulo. Devolve `batchId`, listas de IDs em `created` e `existing`, e `failed` com ID e mensagem por item. O servidor consulta os valores remotos antes de salvar.
- Erros globais seguem o envelope de erro do Financeiro. Sessão inválida retorna 401, permissão insuficiente 403, conector desabilitado 404, ambiente incompatível 409, parâmetros inválidos 422 e falha de leitura do provedor 502.
