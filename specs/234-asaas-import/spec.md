# Importação de assinaturas existentes

Um operador do Financeiro deve poder acompanhar 19 serviços contratados diretamente no Asaas sem obter identificadores técnicos. Ele pode selecionar um lote, pesquisar por cliente ou fatura, conferir contatos e rever o resultado. A mesma pessoa pode contratar dois serviços sem que um substitua o outro.

## Aceite

- A prévia não grava associações. A seleção exclui assinaturas removidas e bloqueia as já acompanhadas. Uma descrição, pessoa, cobrança ou serviço semelhante não basta para deduplicar.
- Antes de confirmar, o usuário vê os vínculos e a receita mensal equivalente. O CRM revalida as condições do Asaas. Uma falha em uma assinatura deixa as demais disponíveis para importação.
- Falta de permissão para contatos impede pesquisar ou associar pessoas. Falta de permissão de operação no Financeiro impede todo o assistente.
- Repetições e confirmações simultâneas não duplicam lançamentos. A consulta não altera o provedor nem dispara comunicações.

Veja o [guia](../../docs/importacao-assinaturas-asaas.md), o [contrato](contracts/api.md) e o [roteiro](../../tests/e2e/asaas-import.md).
