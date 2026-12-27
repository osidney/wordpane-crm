# Homologação de anúncios e conversões

Use o simulador local com os envios desativados. Registre o estado inicial das contas. Não conecte anunciantes externos.

- Como proprietário, abra Marketing, alterne entre as abas e recarregue a página. Confira a seleção, o menu compacto e a ausência de rolagem horizontal na página.
- Em Diagnóstico, execute o teste. Confira a sincronização, as etapas dos funis e as opções de envio. O teste não deve efetuar chamadas a anunciantes.
- Em Rastreamento, use endereço HTTPS com parâmetros de oferta. Informe IDs de campanha, conjunto e anúncio. Confira parâmetros e fragmento. Endereço sem HTTPS ou sem ID de campanha não habilita a cópia.
- Em ambiente isolado, carregue uma campanha de teste e registre uma entrada atribuída. Confira origem em Contatos e no funil, abra Ver jornada e retorne à negociação. Confira também uma origem desconhecida, uma conversa confidencial e isolamento entre empresas.
- Confira jornada, qualificação e vendas após uma mudança de etapa. Compare rentabilidade e dimensões. Uma venda ganha sem liquidação não aumenta o recebido.
- Para captação siga paid-intake.md. Para regras use uma campanha sintética com duas entregas iguais. Verifique a única tarefa na Agenda, a etiqueta e o histórico. Nenhuma mensagem deve ser disparada por uma regra de marketing.
- Em Especialista em tráfego, confira a indicação de análise local e a ausência de autonomia com a instalação em modo simulador. Em outras instalações use docs/marketing-especialista.md.
- O teste de PostgreSQL em marketing-analytics.test.ts cria um banco descartável a partir do esquema local sem dados. Execute com MARKETING_ANALYTICS_POSTGRES=1 e Docker local disponível.
