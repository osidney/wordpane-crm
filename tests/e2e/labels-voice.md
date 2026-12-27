# Roteiro de validação local

1. Em base de demonstração, executar BEGIN, tests/e2e/contact-labels.sql e ROLLBACK no mesmo processo psql com ON_ERROR_STOP. Conferir a classificação sem duplicatas e a tarefa.
2. Com administrador, criar uma etiqueta em Configurações. Atribuir a dois contatos, repetir e conferir o histórico. Filtrar, salvar segmento e abrir o CSV.
3. Abrir uma conversa vinculada, buscar no painel de etiquetas e alterar a seleção. Conferir o contato no funil. Verificar os canais e permissões da empresa.
4. Criar uma regra de teste, verificar a correspondência antes de ativar. Abrir Campanhas, Follow-ups e Resultados → Vendas. Conferir o segmento e a moeda.
5. Em Configurações → Áudio e voz, escolher uma conexão simulada e ouvir a prévia. Conferir a preferência por etiqueta e a geração manual. Não habilitar disparos reais durante o teste.
6. Executar pnpm test tests/unit/labels-speech.test.ts tests/unit/voice-presence.test.ts tests/unit/ai-center-api.test.ts. Conferir no contêiner se ffmpeg produz áudio mono Opus.
