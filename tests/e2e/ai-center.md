# Central de IA

1. Com administrador local, abrir /settings/ai, conferir a configuração anterior e as quatro abas em desktop e celular. Abrir e cancelar a conexão Anthropic. Conferir Áudio e voz.
2. Com provedores simulados, testar chave inválida e salvar uma conexão válida. Confirmar que o GET só retorna os últimos quatro caracteres. Outra organização não deve listar ou conseguir usar a conexão. Membro sem permissão deve receber 403.
3. Selecionar um padrão e uma exceção de atendimento. Simular 503 e 401. Confirmar que a reserva só recebe o conteúdo após indisponibilidade. Testar a precedência por agente e a geração de mídia separada.
4. Comparar duas conexões com dados fictícios e verificar Uso e limites. Conferir consumo sem tarifa e aviso de orçamento. Tentar apagar conexão vinculada e alterar usando revisão antiga, ambas devem ser recusadas.
5. Remover as atribuições e conferir a retomada da configuração anterior. Não enviar mensagens reais.

Cobertura automatizada parcial em tests/unit/ai-center.test.ts.
