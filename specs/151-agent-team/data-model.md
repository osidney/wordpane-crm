# Persistência

A migração 0151 cria agent_team_version e agent_turn. As revisões pertencem à organização. O bloqueio do registro da organização protege a escrita contra alterações concorrentes. Restaurar uma versão carrega o rascunho. A publicação cria nova revisão e cancela sugestões pendentes.

Cada turno pertence a uma conversa e entrada. A restrição composta impede reservas duplicadas. A exclusão do registro de origem remove o turno. O custo é o valor informado por resposta gerada. As conversas com reunião e as negociações ganhas são associações com o cadastro atual, sem atribuição causal. A tela mostra as últimas 100 decisões e 50 versões.
