# Agendar áudio em uma conversa

Pré-condições. CRM local na porta 3220 com Agenda ativa, migração 0118 e simulador de WhatsApp. Usar somente a base de demonstração.

1. Abra a Agenda de uma conversa WhatsApp. Escolha **Agendar mensagem**, **Áudio** e **Gravar áudio**. Termine a gravação e confirme **Usar esta gravação**. Confira que existe prévia e que nenhum envio aconteceu.
2. Preencha data e horário futuros. Agende o áudio e confira a confirmação, a nota interna e o status pendente.
3. Avance o horário do registro na base de teste e aguarde a fila. Confira o áudio no histórico, o status enviado e a remoção da cópia temporária.
4. Repita anexando um arquivo compatível. Reenvie o mesmo pedido com o mesmo identificador e confirme que só há um agendamento.
5. Cancele o segundo agendamento e confirme que o arquivo temporário foi eliminado. Um arquivo incompatível recebe erro sem criar agendamento.
6. Agende uma mensagem de texto na mesma conversa e confirme que continua funcionando.

Automação local. Execute `node --env-file=.env.local-test scripts/e2e-audio-agendado.mjs`. Se necessário, informe o caminho do Chrome em `LOCAL_TEST_CHROME`.
