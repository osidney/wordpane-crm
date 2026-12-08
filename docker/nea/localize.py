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
        '+ "\\n".join(lines)\n        + "\\nEscreva todas as mensagens ao cliente em português do Brasil, inclusive ao retomar conversas com histórico em espanhol. Apresente datas, horários e resultados de ferramentas em português. Os exemplos em espanhol são apenas instruções internas. Deixe o envio de avaliações e a confirmação automática de resolução a cargo das regras do CRM."\n    )')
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

replace("tools.py", "AGENDA_TOOLS = frozenset", '''TOOL_SCHEMAS.append({"type":"function","function":{
    "name":"billing_offer",
    "description":"Quando o cliente pedir uma cobrança, consulte status. Apresente as condições autorizadas. Se ready=false, use link uma vez e envie a URL inteira ao cliente, incluindo o fragmento. Nunca peça CPF ou endereço no chat. Após o cliente preencher, consulte status novamente. Use charge somente após aceite explícito das condições, passando o offerToken de status. Nunca mostre o token da oferta ao cliente. O CRM envia o pagamento pelo WhatsApp. Se o CRM indicar revisão, transfira para a equipe.",
    "parameters":{"type":"object","properties":{"action":{"type":"string","enum":["status","link","charge"]},"confirmed":{"type":"boolean"},"offerToken":{"type":"string"}},"required":["action"]}
}})
AGENDA_TOOLS = frozenset''')
replace("tools.py", '            if name == "update_ficha":', '''            if name == "billing_offer":
                response = await self._ctx.crm._request("POST", "/api/bot/billing", json={
                    "conversationId": self._crm_conv_id, "action": args.get("action"),
                    "confirmed": args.get("confirmed") is True, "offerToken":args.get("offerToken",""),
                })
                if response.status_code == 200:
                    return response.json()
                return {"ok": False, "detalle": "Peça à equipe para conferir a autorização e a cobrança."}
            if name == "update_ficha":''')

replace("tools.py", "CLAVE_DE_HERRAMIENTA = {", 'CLAVE_DE_HERRAMIENTA = {\n    "billing_offer": "cobrar",')

replace("turn.py", "        etapas=etapas_siguientes(context),\n    )",
        "        etapas=etapas_siguientes(context),\n    )\n    runtime.portal_tools = (context or {}).get('portalTools') or []")
replace("turn.py", '                getattr(runtime, "_profile", None),\n            ),',
        '                getattr(runtime, "_profile", None),\n            ) + portal.schemas(getattr(runtime, "portal_tools", [])),')
replace("turn.py", "from app.tools import (", "from app import portal\nfrom app.tools import (")
replace("tools.py", '            if name == "billing_offer":',
        '            from app import portal\n            if name in portal.GROUPS:\n                return await portal.execute(self,name,args)\n            if name == "billing_offer":')


# Reutiliza a transcrição e o provedor de áudio do CRM. Mantém o fluxo antigo
# quando conectado a outro CRM ou a uma instalação sem transcrição dedicada.
audio_start = """async def _audio(ctx: AppContext, msg: InboundMessage) -> MediaPart:
    if not msg.media_id:
        return _honest_failure(msg)
"""
replace("media.py", audio_start + '    data, mime = await ctx.crm.get_media(msg.media_id)\n',
        audio_start + '''    if msg.media_id.startswith("ma_") and hasattr(ctx.crm, "_request"):
        response = await ctx.crm._request(
            "POST", f"/api/bot/media/{msg.media_id}", timeout=65.0
        )
        content_type = response.headers.get("content-type", "")
        if content_type.startswith("application/json"):
            payload = response.json()
            transcript = payload.get("transcript")
            if isinstance(transcript, str) and transcript.strip():
                kind = "Nota de voz" if msg.media_voice else "Áudio"
                return MediaPart(text=f"[{kind} do cliente, transcrito]: {transcript}")
            if response.status_code != 405 and payload.get("error", {}).get("code") != "audio_provider_unconfigured":
                return _honest_failure(msg)
        elif response.status_code not in (200, 404, 405):
            return _honest_failure(msg)
    data, mime = await ctx.crm.get_media(msg.media_id)
''')
