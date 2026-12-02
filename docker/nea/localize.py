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
