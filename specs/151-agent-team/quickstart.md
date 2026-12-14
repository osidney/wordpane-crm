# Teste local

Abra /agent. Selecione Usar equipe inicial. Revise Lia, Caio e Nina. Em Laboratório escolha Canal de teste, depois Lia como agente anterior. Digite uma solicitação de proposta e verifique a passagem para Caio. Marque a intervenção humana. Não publique o rascunho para testar. Em Canais e regras escolha Observação para uma conexão autorizada antes de qualquer teste real.

Para os testes de integração, use um banco PostgreSQL descartável em 127.0.0.1 com as migrações aplicadas. Defina AGENT_TEST_DB apenas no processo de teste. Execute pnpm exec vitest run tests/unit/agent-team-postgres.test.ts. O teste usa mensagens, modelo e transporte simulados com dados relacionais reais de uma organização temporária.
