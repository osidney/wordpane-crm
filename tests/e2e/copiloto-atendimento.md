# Copiloto de atendimento

Em ambiente de teste, conecte um provedor de IA simulado e use uma conversa aberta com mensagens.

1. Na Caixa de entrada, abra **Copiloto de atendimento**, selecione **Responder** e gere uma sugestão. Edite o texto e use **Usar na resposta**. A prévia deve ser aplicada ao campo de resposta sem enviar nada ao cliente.
2. Repita com texto já digitado. A nova sugestão deve ser acrescentada ao final do rascunho.
3. Com a última mensagem enviada pela equipe e a negociação aberta, gere **Retomar conversa**. Registre uma nova mensagem do cliente antes de aplicar a sugestão. O CRM deve pedir para atualizar o contexto.
4. Tente preparar uma retomada após a negociação ser ganha ou perdida. O CRM deve recusar a operação.
5. Repita a geração com um usuário sem permissão para operar a Caixa de entrada ou acesso à conversa. O CRM não deve entregar transcrição, catálogo ou sugestão.
