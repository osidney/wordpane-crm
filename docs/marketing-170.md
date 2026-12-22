# Marketing e atendimento · 1.70.0

Use o perfil proprietário com Marketing habilitado. Para dados externos, a conta precisa estar vinculada ao perfil correto da Zernio. Permissões e disponibilidade dependem de cada rede. A demonstração local usa WORDPANE_LOCAL_SIMULATOR=1. As ações simuladas não comprovam autorização ou entrega externa.

## O que verificar

1. Em [Redes sociais](marketing-redes-sociais.md), escolha os perfis de destino, prepare uma legenda e revise o rascunho. Confira calendário, mídia por URL HTTPS e métricas. Para publicar, habilite MARKETING_SOCIAL_WRITES=1 e confirme a ação.
2. Em Reputação, consulte o perfil da empresa no Google, avaliações e desempenho. Confira sugestões de resposta, alterações de cadastro e horários. O acompanhamento no Meu Dia é opcional e considera as 50 avaliações mais recentes.
3. Em Comentários, selecione a publicação e confira os comentários. Regras de palavra exata começam pausadas. Verifique sobreposição com as regras de Instagram do CRM antes de ativar.
4. Em Menções, consulte as contas vinculadas e revise as ações disponíveis por rede. O alcance é limitado às menções retornadas pela plataforma. MARKETING_COMMUNITY_WRITES=1 libera as operações externas das áreas 2 a 4.
5. Em [Ligações](voz-zernio.md), verifique provisionamento e roteamento SIP. A autorização CRM_ZERNIO_VOICE=1 é separada da discagem piloto. Teste somente com linha e destino autorizados.
6. Em Conversões, revise o evento, a referência de consentimento e a regra de destino. O CRM verifica atribuição, identificadores de clique e duplicidade com o funil. O envio usa MARKETING_CONVERSION_WRITES=1 e confirmação por evento. A janela de análise é a dos leads do relatório. Uma resposta incerta exige conferência no provedor antes de qualquer tentativa manual. Aceite da API não comprova atribuição final pela rede de anúncios.

## Revisão local

Com o seed de demonstração e sem contas de publicidade reais, execute scripts/local/testar-marketing.mjs com Node e o arquivo de ambiente local. O script usa a porta 3220 e gera capturas em MARKETING_DIR. Verifique também os atalhos da Caixa de entrada e a configuração de voz. Antes de um piloto, valide cada integração em uma conta isolada com permissões mínimas e confira o histórico na plataforma de destino. Não habilite flags em lote.
