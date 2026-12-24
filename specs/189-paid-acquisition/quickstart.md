# Ativação assistida

1. Faça backup do PostgreSQL. Na inicialização aplique em ordem as migrações do diário até 0233. Confira a versão da aplicação e os logs da fila.
2. Em Marketing → Contas conectadas, sincronize uma conta. Confira moeda e fuso. Rode Conversões → Diagnóstico. O teste local verifica registros e configuração. Faça a homologação do provedor com uma conta de teste.
3. Em Funil de vendas, configure a etapa de qualificação e o destino das conversões. Revise os eventos diretos e o fluxo da Zernio separadamente. A opção ATRIBUCION controla a captura do identificador de anúncio do WhatsApp e a integração correspondente.
4. Em Conversões → Rastreamento, gere um link com os IDs da campanha e do anúncio. Para entrada de formulário, prepare um webhook de Formulários com responsável e mapeamento. Em Captação de leads, configure e teste a integração. Guarde credenciais somente no servidor. TikTok usa Make. Consulte tests/e2e/paid-intake.md.
5. Em Conversões → Automações, simule antes de ativar. Configure agente e cadência nas regras da etapa. A sugestão de produto acompanha a tarefa. Não há envio comercial direto pelo roteador.
6. Confira Jornada dos clientes, Eventos de conversão e Anúncios → Rentabilidade. O envio por Zernio exige MARKETING_CONVERSION_WRITES=1 e revisão por evento.
7. Em Análises com IA → Especialista em tráfego, teste as recomendações. Confira docs/marketing-especialista.md antes de permitir escrita externa. Mantenha limites nativos no provedor. A pausa é reativa e depende da atualização dos gastos.
8. Para interromper, pause as regras, cancele as proteções, desative as entradas, desligue as flags de escrita e reinicie a aplicação. Preserve os históricos para conciliação. Para reverter, use a versão anterior compatível com o banco ou teste a restauração da cópia em instância separada.
