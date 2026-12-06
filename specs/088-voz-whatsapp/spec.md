# Voz da IA no WhatsApp

Configurações → IA → Voz da IA no WhatsApp permite conectar a ElevenLabs, consultar modelos de síntese, buscar vozes, ouvir uma prévia e escolher a política de resposta. A chave fica cifrada e a resposta automática vem desligada.

O bot envia respostas ao CRM pela API existente. A resposta pode ficar em texto, virar mensagem de voz quando o último item do turno foi um áudio ou usar voz sempre que a conversa for do WhatsApp. O modo misto envia áudio seguido do texto original. Links e instruções de pagamento para copiar continuam por escrito. A apresentação é opcional e pode usar o nome do agente e o primeiro nome do contato. Um agente compatível pode informar uma fala própria em `speechText` para acompanhar o texto.

O CRM valida áudio Ogg/Opus mono, preserva o histórico do que foi falado e reaplica as regras de janela e pausa antes de enviar. Se a síntese falhar, usa o texto original. Em entrega de voz inconclusiva preserva o registro de falha e evita repetir por outro formato. No Laboratório a resposta segue simulada e não consome síntese. Um turno com áudio já registrado reutiliza o envio se o cérebro repetir a requisição.

Na Prospecção, o usuário pode preparar e revisar um arquivo de voz da abordagem. Na Caixa de entrada ele pode anexar esse arquivo, e em Campanhas a Uazapi pode enviar uma nota de voz Ogg/Opus aprovada. A automação de prospecção e as regras de envio das campanhas continuam exigindo a autorização existente.
