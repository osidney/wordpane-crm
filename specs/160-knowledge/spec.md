# Conhecimento avançado · CRM 1.12.0

Em **Agentes → Conhecimento**, o proprietário publica até 30 fontes de 30 mil caracteres por organização. Pode restringir cada fonte a um departamento ou agente publicado. O agente deve estar ativo e ter permissão para consultar conhecimento compartilhado. Os documentos particulares continuam vinculados à revisão do perfil.

## Importação e atualização

Revise o conteúdo antes de publicar. PDFs de até 5 MB podem misturar texto e digitalizações. O importador processa até 60 páginas e até 12 páginas sem texto com OCR local em português. Confiança abaixo de 80% ou truncamento exigem revisão. A leitura de anexos recebidos em conversas segue o fluxo anterior.

Uma página pública HTTPS pode ser verificada manualmente ou a cada 1, 7 ou 30 dias. A atualização cria uma proposta de alteração. Compare o texto e aprove ou descarte a mudança. Erros de leitura preservam a versão publicada. A pausa da agenda mantém o conteúdo disponível. Para interromper o acesso, desative a fonte. O histórico mantém 25 eventos. URL e conteúdo ficam criptografados.

## Uso no atendimento

A busca local combina termos e conceitos comerciais em português. O índice em memória depende da empresa, do agente, departamento e versões visíveis. O vocabulário limita as paráfrases reconhecidas. O Laboratório mostra os trechos recuperados em simulações com geração. Na conversa, o proprietário com acesso ao atendimento pode consultar os trechos registrados na sugestão ou em Detalhes da IA. Versões removidas ou sem permissão ficam ocultas. O selo Citado exige correspondência literal entre aspas com pelo menos dez caracteres. Uma paráfrase permanece como Consultado.

Os dados comerciais vêm do catálogo ativo e de até três propostas publicadas e válidas do contato, quando o agente tem as permissões necessárias. Simulações não leem propostas reais. A conferência automática verifica valores em reais, percentuais, datas e durações em formatos reconhecidos. Não garante interpretação de condições por extenso. Antes do envio, mudanças nas fontes consultadas ou nos dados comerciais registrados invalidam a resposta. A validação externa deve incluir perguntas reais com preços conflitantes e avaliação das citações.

## Operação local

A migração 0161 cria a base de fontes. A imagem inclui Tesseract e o idioma português. Execute node scripts/agent-pilot.mjs com Docker disponível para testar isolamento, revogação após aquecimento do índice, atualizações simuladas e restauração em banco descartável.
