# Diagnóstico e metas

Com o Compose local em 127.0.0.1:3220, execute `node scripts/local/testar-diagnostico.mjs .env.local-test`. Opcionalmente, defina CATALOG_SCREENSHOTS para um diretório de capturas.

O roteiro cria uma organização temporária e injeta agentes fictícios somente na resposta de leitura da equipe pelo navegador. Em 1440 e 390 px, consulta as duas APIs locais, verifica o escopo da resposta do diagnóstico, alterna agente, filtra pendências e valida a antecedência da agenda. Em Metas, valida o estado vazio, cria meta em rascunho, compara equipes com membros compartilhados e descarta alterações. Ao concluir, confere a ausência de publicação ou envio e remove a organização temporária.

Na revisão com dados densos, verificar se ganhos assistidos não se repetem quando dois agentes movimentam a mesma negociação antes de um ganho. Sem a data da mensagem recebida, a duração não deve ser contada como zero. Um agente compartilhado entre equipes aparece apenas nos totais individuais.
