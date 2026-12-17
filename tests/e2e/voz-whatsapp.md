# Respostas por voz no WhatsApp

Use banco local, um cérebro de teste, uma conexão simulada de WhatsApp e a ElevenLabs simulada ou uma conta autorizada para testes.

1. Em Configurações → IA, confirme estado inicial desativado. Informe uma chave, busque modelos e vozes, escolha modelo e voz e ouça a prévia.
2. Escolha áudio somente após áudio do cliente e use o formato misto. Em uma conversa de teste, envie texto e confirme resposta em texto. Depois envie áudio e confirme voz seguida do texto.
3. Confira primeiro nome, apresentação e o conteúdo falado no histórico. Teste somente áudio, passando depois uma resposta com link que precisa ficar disponível por escrito.
4. Simule falha na síntese e confirme resposta em texto. Pause o agente enquanto gera a voz e confirme que ele não envia. Repita a requisição do mesmo turno após receber o áudio e confira que ela não duplica a mensagem.
5. Gere e baixe a voz de um rascunho de Prospecção e anexe o Ogg a um rascunho de Campanhas Uazapi. Confira que a geração não envia mensagem para clientes e que o formato de nota de voz segue as autorizações habituais.

## Especialistas da central

Use organização fictícia e WhatsApp, IA e ElevenLabs simulados. Não use chaves ou canais reais.

1. No editor, abra Inteligência e voz em desktop e celular. Sem credencial, confira a orientação e o link. Com o simulador, busque uma voz, selecione-a e confira a reprodução da prévia. Salve no rascunho e confira ID, velocidade, formato e modo ao reabrir.
2. Na central isolada, desative a permissão do especialista e confirme texto. Habilite a permissão com voz global desligada e repita. Habilite a voz na empresa e configure o agente para responder apenas a áudio. Uma mensagem escrita deve manter a resposta em texto.
3. Simule uma entrada em áudio com transcrição atrasada dois segundos. Verifique o nome do especialista na apresentação, a voz escolhida e o texto complementar quando configurado. Repita pausando a IA durante a espera e confirme ausência de envio.
4. Simule nota com apenas resumo, transcrição falha e pendência acima de seis segundos. Confira o motivo na central, ausência de geração de resposta e encaminhamento no modo automático. Teste também um lote com texto mais áudio indisponível.
5. Simule falha de síntese e confira uma resposta escrita. Em timeout de entrega ao WhatsApp, verifique que não houve nova tentativa por texto.
6. Em Prioridades comerciais, confirme um retorno com revisão e confira que ele requer ação humana. Em Aprendizado, aproveite uma correção, teste bloqueio de dados sensíveis, revise as instruções e descarte o rascunho.
