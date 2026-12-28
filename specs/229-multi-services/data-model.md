# Relações

- A relação entre contato e negociação passa de um para um a um para muitos. O índice parcial preserva no máximo um cartão principal por contato para rotinas antigas. A chave da solicitação evita repetir uma criação.
- A negociação carrega título, nome público do serviço, ciclo pontual ou mensal, responsável, situação operacional e opção de visibilidade. Uma negociação ganha representa o serviço. Não há cópia da pessoa.
- A proposta, o contrato e a solicitação do portal usam uma chave estrangeira composta por empresa, contato e negociação. A remoção física da negociação desfaz o vínculo nesses documentos. Uma mudança de etapa, de nome público, de contato ou remoção do quadro revoga o compartilhamento.
- As propostas antigas herdam o vínculo compatível com o contato no momento da migração quando o cartão já existia na data de criação. Não inferir por texto. Contratos anteriores podem ser vinculados manualmente. As renovações herdam o vínculo existente na criação.
- Projetos usam a proposta de origem. As tarefas usam referências de tipo lead. Ações, reuniões e cobranças usam o identificador da negociação. Para relatórios, pagamentos sem confirmação datada são separados por competência de vencimento.
