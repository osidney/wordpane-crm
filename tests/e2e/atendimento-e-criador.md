# Atendimento e criação assistida

No Compose local em 127.0.0.1:3220, use contas fictícias temporárias e canais desconectados dos provedores reais.

1. Execute `node scripts/local/testar-atendimento.mjs .env.local-test`. Verifique operador, última IA, troca de agente, autoria da mensagem, pausa e ausência de instruções na resposta da API.
2. Execute `node scripts/local/testar-criador.mjs .env.local-test`. Gere uma sugestão com IA simulada e compare a equipe com a proposta. Simule a jornada e confira indicadores sem atividade.
3. Execute `node scripts/local/testar-biblioteca.mjs .env.local-test` e `node scripts/local/testar-equipes.mjs .env.local-test`. Confira os filtros, limites, duplicação e o descarte de alterações.
4. Ao homologar com provedor autorizado, valide em empresa de teste que a desativação de um módulo ou mudança de situação entre consulta e aprovação invalida a sugestão anterior. Não use dados reais.
