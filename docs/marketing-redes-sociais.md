# Redes sociais no Marketing

## Configuração

O proprietário ativa Marketing e usa uma chave salva da integração Zernio da mesma empresa. Conecte as contas de publicação no perfil correto. Acesso a anúncios e permissões de postagem são independentes. A consulta de contas filtra apenas perfis ativos e habilitados. Uma única conexão é selecionada automaticamente.

O envio externo fica desligado por padrão. Somente após homologar as redes, configure `MARKETING_SOCIAL_WRITES=1` no serviço da instalação que deve autorizar envios. A elaboração de conteúdo e a análise de métricas continuam disponíveis com o envio desativado. A análise depende da permissão de leitura e do plano na Zernio.

Em `WORDPANE_LOCAL_SIMULATOR=1`, contas, sugestões, métricas e aprovações são simuladas. O simulador nunca chama a Zernio ou a IA externa nesta tela. Rascunhos de demonstração ficam separados dos reais.

## Fluxo de publicação

1. Em Marketing → Redes sociais, selecione a chave e os destinos. Use somente contas da mesma empresa.
2. Escreva a legenda. Para obter uma sugestão, confirme o envio da ideia à IA e clique em **Usar legenda** somente após revisar. A ideia para o assistente pode ter até 1.500 caracteres.
3. Para incluir mídia, informe a URL HTTPS pública de um arquivo. Não cole links privados ou confidenciais. O CRM permite uma imagem ou um vídeo por publicação. Instagram exige mídia. No TikTok, selecione vídeo e conclua o rascunho no aplicativo após o aviso na caixa do criador.
4. Para agendar, escolha uma data e hora no fuso do dispositivo e deixe pelo menos um minuto de antecedência após a confirmação. O calendário mostra a data escolhida ou a data de criação do conteúdo sem agendamento.
5. Salve e revise. **Manter rascunho** conserva o conteúdo local. **Aprovar e publicar agora** ou **Aprovar e agendar** envia o pedido para a Zernio. A aprovação nesta versão é do proprietário do CRM. Não há link de aprovação por terceiros.
6. Na biblioteca, consulte a entrega pelo ID da publicação. Em caso de resultado incerto ou parcial, confira a conta e os destinos afetados na Zernio antes de repetir. A ação **Usar como modelo** cria uma cópia no editor, sem manter o horário anterior. A biblioteca mostra os últimos 500 itens da conexão criados pelo CRM. Não modifica publicações já agendadas na rede.

## Métricas

O painel mostra os totais das publicações do perfil na plataforma selecionada no período em UTC, incluindo publicações feitas fora do CRM quando disponíveis. Visualizações, impressões, seguidores e engajamento dependem da rede. Os horários recomendados usam a média histórica de interações da conta em UTC. Os resultados das plataformas e os valores da mídia paga usam definições e janelas próprias e não devem ser somados como se representassem públicos exclusivos.

## Testes e referências

Use `MARKETING_SOCIAL_POSTGRES=1 pnpm exec vitest run tests/unit/marketing-social.test.ts` para incluir o PostgreSQL descartável. A homologação com contas reais é separada.

- [Publicações](https://docs.zernio.com/products/posting)
- [Agendamento](https://docs.zernio.com/products/scheduler)
- [Métricas](https://docs.zernio.com/products/analytics)
- [Horários](https://docs.zernio.com/analytics/get-best-time-to-post)
