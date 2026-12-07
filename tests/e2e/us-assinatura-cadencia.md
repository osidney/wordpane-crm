# Assinatura e cadência na Caixa de entrada

Execute contra a porta 3220, com o simulador ativo. Para testar a API do agente, use a mesma chave de teste `BOT_API_KEY` no contêiner e na execução do script.

1. Abra uma conversa de demonstração. Ative **Assinatura das respostas** e reabra a página. Envie um texto e confira o nome do atendente no histórico. Em outra conversa, confirme que a assinatura continua desativada.
2. Desative a assinatura, envie outro texto e confirme que o nome não foi acrescentado. Registre uma nota interna e confira o conteúdo original.
3. Em **Agente → Comportamento**, salve o ritmo **Natural**. Envie uma resposta via mock e confirme a pausa para texto longo. Mude para **Sem pausa adicional** e confirme a diferença.
4. Pause a IA durante a espera e confirme que a resposta pendente não é enviada.
