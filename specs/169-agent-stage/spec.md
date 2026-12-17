# Movimentações de agentes no funil

A migração 0166 adiciona um retrato lógico opcional ao evento imutável. Somente a execução interna de um avanço de etapa por um agente registra seu identificador, nome histórico e modelo. O CRM busca a foto personalizada da versão publicada sem duplicá-la em cada evento. Sem identificação, exibe Automação. Não há atribuição retroativa.

O quadro recebe somente os dados de contatos e conversas visíveis. A consulta procura automações nos cinco eventos mais recentes de cada negociação. O card identifica a última mudança confirmada se ainda corresponder à etapa atual. Uma ação humana posterior remove o destaque. O histórico respeita o funil e os filtros. O evento pipeline.updated invalida a consulta, sem expor no stream nomes, fotos ou etapas. O primeiro carregamento não dispara um aviso de movimentação.
