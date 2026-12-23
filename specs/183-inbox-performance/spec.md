# Desempenho da caixa de entrada

- O histórico usa prévias de até 576 px para fotos JPEG, PNG e WebP quando a conversão reduz o tamanho. O original continua disponível na ampliação. Conferir a permissão antes de toda leitura do cache. Limitar a 16 MiB e 500 miniaturas por processo, com até duas conversões concorrentes.
- Acima de 80 mensagens, montar o trecho visível, seis mensagens de margem de cada lado e os itens em reprodução. Preservar a consulta de mensagens antigas, citações, menções e leitura fora do fim.
- Eventos de mensagem e conversa são agrupados em uma consulta por IDs, com escopo idêntico ao da lista. Remover os itens que deixaram de pertencer ao escopo. Eventos sem ID, lotes acima de 40, reconexão e reconciliação periódica usam a lista completa. O filtro de IDs é interno, sem mudança na API pública v1.
