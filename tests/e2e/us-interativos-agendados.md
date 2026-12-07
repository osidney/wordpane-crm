# Agendar botões e carrossel

Use a instalação local da porta 3220 com Agenda e simulador Uazapi ativos. Execute `node --env-file=.env.local-test scripts/e2e-interativos-agendados.mjs`. Para usar o Chrome instalado, informe o executável em `LOCAL_TEST_CHROME`.

1. Em uma conversa WhatsApp da demonstração, abra **Agenda da conversa → Agendar mensagem → Botões**. Preencha mensagem, rótulo e ação, escolha data futura e agende. Confira o agendamento na nota interna, sem um envio imediato.
2. Repita com **Carrossel**, usando dois cartões com imagem HTTPS e um botão por cartão. Programe a execução para o mesmo horário.
3. Avance o horário somente na base de testes. Confira que cada item muda para enviado e aparece no histórico com os dados interativos.
4. Tente salvar a mesma solicitação duas vezes. Deve haver apenas uma entrada. Cancele outro item pendente e confira que fica cancelado. Uma URL inválida deve ser rejeitada.
5. Rode também `scripts/e2e-audio-agendado.mjs` para cobrir texto e áudio.

Antes de reverter para uma versão anterior à 2.12.1-br.86, confira se existem interativos pendentes na fila. Mantenha a fila parada durante a reversão ou cancele os interativos pendentes antes de reativar o worker antigo.
