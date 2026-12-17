# Vendas para retomar

1. Em uma instância de demonstração, simule um orçamento sem resposta há 30 minutos, uma proposta enviada que vence em dois dias e uma proposta aceita vinculada a uma cobrança pendente. Confira os três avisos em Meu dia.
2. Abra a evidência do orçamento. Em outra negociação, use **Criar tarefa** e confira o vínculo. Clique em **Revisar resposta**, confirme que o texto é editável e que nenhuma mensagem foi enviada.
3. Envie a resposta. Confirme que o aviso sai da fila e a negociação passa a contar em Resultados. Tente reutilizar o rascunho e confira que ele não registra um segundo envio de retomada.
4. Confirme uma cobrança vinculada pelo simulador Asaas. Confira o aviso no Meu dia e os valores em Resultados. Mude o período, o funil e o escopo de acesso. Pagamentos de teste, cobranças sem vínculo e cobranças confirmadas antes do envio precisam ficar fora dos totais.

### Retomada individual com dados fictícios

1. Execute a suíte recovery-specialist e os testes de Follow-up. Para recovery-postgres defina AGENT_TEST_DB apontando **somente para um banco descartável zerado em 127.0.0.1**, com o esquema atual. O teste utiliza provedor e transporte simulados. O worker pode processar qualquer item presente no banco de teste.
2. Confira a paginação com mais de 20 oportunidades, abra uma ficha e selecione Planejar retorno. Sem consentimento, a opção automática deve informar o bloqueio e impedir confirmação.
3. No ambiente isolado, configure uma rota publicada com histórico e autorização automática de follow-up. Após uma saída para cliente com consentimento, confira o nome do especialista e a versão. Alterar o prazo deve desmarcar a confirmação.
4. Agende uma vez. Confira a prevenção de duplicação. Teste resposta, pausa humana, mudança de versão e interrupção pelo operador antes do vencimento. Não deve existir envio automático após essas mudanças.
5. Em outro contato, complete o ciclo com transporte de teste, resposta e ganho. Confira os resultados em Recuperação pela etapa inicial, inclusive ao atualizar e ao alternar etapas.
