# Equipes virtuais

Rode `node scripts/local/testar-equipes.mjs .env.local-test` contra a instância local em 127.0.0.1:3220. O teste cria uma organização descartável e remove seus dados ao finalizar.

1. Crie Comercial e Recepção com agentes do zero e canal de teste. Na Recepção, encaminhe para Comercial quando o texto mencionar preço.
2. Salve Comercial como modelo privado e abra uma cópia sem substituir o agente original.
3. Publique somente na organização descartável com central desligada. Recarregue a página, abra a simulação e confira a transferência da Bia para a Dora com aprovação. Não use geração de respostas.
4. Confira a persistência de duas equipes, um modelo privado e zero mensagens.

Em testes manuais adicionais, use duas conexões com regras homônimas, valide o bloqueio de destino fora do horário, duplique um fluxo com ramificações e confirme a mudança para laboratório. Confira que a versão anterior permanece intacta ao descartar o rascunho.
