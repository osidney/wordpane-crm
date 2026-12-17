# Fontes externas e entrega de eventos

Em instalação isolada use scripts/local/testar-conectores.mjs com o arquivo de ambiente do CRM local. A prévia de ERP é simulada pelo navegador. Confira que o conteúdo aparece em 1440 e 390 px, que a periodicidade pode ser escolhida e que cancelar não cria uma fonte.

O teste tests/unit/agent-connectors.test.ts substitui o transporte de rede. Verifica seleção de campos, escopo somente de leitura, autenticação, limites e isolamento das prévias. Com AGENT_TEST_DB apontando para um banco PostgreSQL descartável em 127.0.0.1, tests/unit/connector-postgres.test.ts valida o armazenamento cifrado, o acesso e a aprovação de versões. Nomeie o banco qa_crm_hook_worker exclusivamente para verificar também a fila com HTTP simulado. Nunca use dados reais. O teste executa o trabalhador de fila, inclusive a limpeza de registros.

Na homologação do proprietário, use somente contas de teste. Configure uma fonte pequena, dê acesso a um agente e confirme no Laboratório que outra equipe sem acesso não recebe o conteúdo. Altere uma linha na origem e consulte novamente. Compare a versão publicada antes e depois da aprovação. Revogue o acesso e repita a consulta.

Teste a saída com um webhook de homologação sem efeitos externos. Registre o segredo e verifique a assinatura. Edite a inscrição e confirme que o evento de teste é identificado no receptor. Retorne um erro temporário seguido de sucesso e confira o identificador estável. Pause o destino e confirme que nenhum novo teste pode ser enfileirado.
