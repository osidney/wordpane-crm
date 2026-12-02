"""Localiza as instruções da versão do Nea fixada no Dockerfile."""
from pathlib import Path


def replace(file, old, new):
    path = Path("/app/app") / file
    source = path.read_text()
    if source.count(old) != 1:
        raise ValueError(f"Revise a localização de {file} para esta versão do Nea.")
    path.write_text(source.replace(old, new))


replace("prompt.py",
        'Español neutro de negocios, de "tú", frases cortas, cero corporativo. Si el perfil del negocio define un tono, ese tono manda.',
        'Responda ao cliente em português do Brasil, tratando-o por você. Use frases curtas e o tom definido no perfil.')
replace("prompt.py", '+ "\\n".join(lines)\n    )',
        '+ "\\n".join(lines)\n        + "\\nEscreva todas as mensagens ao cliente em português do Brasil, inclusive ao retomar conversas com histórico em espanhol. Apresente datas, horários e resultados de ferramentas em português. Os exemplos em espanhol são apenas instruções internas."\n    )')
replace("prompt.py", "Escribe UN único mensaje corto de seguimiento:",
        "Escreva uma única mensagem curta de acompanhamento em português do Brasil:")
replace("llm.py", 'language="es"', 'language="pt"')
replace("llm.py", "Transcribe este audio al español. ", "Transcreva o áudio no idioma original, sem traduzir. ")

# A confirmação de agendamento é enviada diretamente após a chamada da ferramenta.
for old, new in [
    ('or "el horario acordado"', 'or "o horário combinado"'),
    ('Listo, tu cita quedó confirmada para {label}.', 'Pronto! Seu agendamento está confirmado para {label}.'),
    ('Enlace de la reunión: {data', 'Link da reunião: {data'),
    ('El enlace de la videollamada te llegará por aquí en un momento.', 'Você receberá o link da videochamada por aqui em instantes.'),
    ('También quedaron activados los recordatorios que autorizaste.', 'Os lembretes que você autorizou também foram ativados.'),
]:
    replace("tools.py", old, new)

replace("prompt.py", "    tz = tz or DEFAULT_TZ\n    now = now or datetime.now(timezone.utc)\n    lines:", "    from app.response_trace import start\n    start(conv.crm_conversation_id, profile)\n    tz = tz or DEFAULT_TZ\n    now = now or datetime.now(timezone.utc)\n    lines:")
replace("llm.py", "                reply = self._parse(resp)", "                from app.response_trace import model\n                model.set(getattr(resp, 'model', None) or self._model)\n                reply = self._parse(resp)")
replace("crm.py", '        resp = await self._request(\n            "POST",\n            "/api/bot/messages",', '        from app.response_trace import payload\n        resp = await self._request(\n            "POST",\n            "/api/bot/messages",')
replace("crm.py", 'json={"conversationId": conversation_id, "text": text},','json={"conversationId": conversation_id, "text": text, **payload(conversation_id)},')
