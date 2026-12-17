# Avanços automáticos no quadro local

Em instância isolada com a migração 0166, configure um agente fictício habilitado para mover de Novo a Qualificação, regras automáticas no funil e conversa simulada sem intervenção humana.

1. Abra o quadro e acione o avanço pelo simulador. Confira a nova etapa sem recarregar, destaque temporário, texto, nome, hora e retrato do agente.
2. Abra Histórico e a negociação. Verifique também a nota de justificativa.
3. Filtre de forma a ocultar a negociação. O histórico não deve exibir a movimentação. Com acesso bloqueado, a API também não deve retornar os dados.
4. Recarregue e confira ausência de aviso de evento novo. Mova manualmente para outra etapa e confira a retirada da atribuição no cartão.
5. Tente sugestão sem aprovação e tentativa bloqueada por regra. Nenhuma deve contar como movimento confirmado.

O roteiro local automatizado scripts/local/testar-funil-vivo.mjs prepara uma sugestão fictícia de Copiloto, aprova pela API do CRM e verifica a proteção contra repetição. Exercita a atualização do navegador e a remoção da atribuição após mudança manual. A geração da sugestão por um provedor real e o fluxo automático sem aprovação devem ser validados separadamente.

Para o caminho automático, execute tests/unit/agent-team-postgres.test.ts com AGENT_TEST_DB descartável em 127.0.0.1 e as migrações atuais. O modelo simulado pede uma etapa autorizada. Dois processamentos concorrentes devem produzir apenas uma mudança atribuída a Lia. O transporte permanece simulado.
