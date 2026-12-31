# Conferência local

Use um banco PostgreSQL descartável com as migrações aplicadas, Agenda habilitada e um CRM com URL pública HTTPS. Substitua SMTP, Google e canais por simuladores.

Em **Configurações → Módulos → Agenda → Confirmações e lembretes**, habilite os canais em teste e selecione as antecedências. O responsável deve autorizar notificações em **Meu perfil**. Confira o [roteiro](../../tests/e2e/agenda-conversa-agente.md).

Os testes de PostgreSQL em `tests/unit/meeting-*-postgres.test.ts`, `public-attendance-postgres.test.ts` e `agent-team-postgres.test.ts` usam `AGENT_TEST_DB` apontando para um banco temporário em 127.0.0.1. Não use dados reais para esses testes.
