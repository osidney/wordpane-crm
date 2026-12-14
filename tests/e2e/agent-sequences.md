# Sequências de ações na conversa

Use um ambiente de teste isolado, um canal simulado, uma tarefa e um contato de teste. Execute o teste automatizado com AGENT_TEST_DB apontando para o PostgreSQL local descartável com as migrações aplicadas.

```sh
pnpm exec vitest run tests/unit/agent-team-sequence.test.ts
```

## Copiloto

1. Configure o agente com permissão de qualificação, criação de tarefa e sequências. Publique uma regra para o canal em modo Copiloto.
2. Simule uma mensagem de interesse em um curso com pedido de retorno. Configure o modelo simulado para retornar o objeto abaixo.
3. Confira na caixa de entrada se o plano exibe as duas ações na ordem proposta. Antes da aprovação, a ficha e as tarefas permanecem inalteradas.
4. Aprove o plano em duas abas ao mesmo tempo. Apenas uma aprovação deve ser aceita. Confira a ficha atualizada, uma única tarefa vinculada à conversa e nenhuma mensagem enviada.
5. Repita com outra solicitação e envie somente o texto. Verifique que nenhuma etapa desse plano foi executada.

```json
{
  "reply": "Obrigado pelo interesse!",
  "summary": "Solicitou retorno sobre o curso",
  "action": "qualify",
  "detail": "Curso de inglês",
  "plan": [
    {"action": "qualify", "detail": "Curso de inglês"},
    {"action": "task", "detail": "Retornar amanhã"}
  ]
}
```

## Automático e falhas

1. Mude o canal para Automático. Autorize apenas a qualificação automática. O conjunto deve aguardar aprovação antes de qualquer ação.
2. Autorize também a criação automática de tarefa. Confirme que as ações acontecem em sequência e que o texto é enviado apenas uma vez depois da conclusão.
3. Simule falha ao criar a tarefa. Confira a indicação de uma ação confirmada em duas, a qualificação preservada e nenhum envio. Repetir o mesmo evento não deve executar novamente o plano.
4. Teste uma etapa de funil antes da última ação, uma ação repetida e uma cobrança dentro do plano. O sistema deve rejeitar cada sequência inteira.
