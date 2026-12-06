# Caixa de e-mail

O módulo é ativado por organização em Configurações → Módulos. Cada caixa tem servidores IMAP e SMTP, credenciais criptografadas, política de acesso por membro, assinatura e janela inicial de histórico. O SMTP de notificações da conta tem ciclo próprio.

A interface combina as caixas autorizadas e oferece busca, pastas do CRM, atribuição, notas internas e uma área de leitura. Acesso ao conteúdo, anexos e envio é verificado no servidor. Vínculos e rascunhos seguem as permissões de origem. Notas internas ficam no CRM. As ações de prospecção, WhatsApp e convite iniciam uma revisão humana.

A sincronização incremental mantém cursores IMAP por pasta e UIDVALIDITY. O conteúdo é exibido como texto, sem carregar HTML ou imagens remotas. Envios agendados passam por uma fila persistente. Se a entrega ao SMTP for inconclusiva, a fila solicita conferência e evita reenvio automático. Anexos ficam limitados a 4 MB somados nos envios e nas cópias importadas. Para mensagens maiores, o CRM mantém o cabeçalho para consulta pelo provedor.

No ar, a aplicação precisa alcançar o servidor IMAP em 993 ou 143 e o SMTP em 465 ou 587. Ambos exigem TLS com certificado válido. A validação inicial testa autenticação nas duas conexões. A sincronização da primeira versão cobre Entrada e a pasta IMAP marcada como Enviados. Estados de leitura e arquivo são do CRM. A fila registra aceitação pelo servidor e não mede abertura nem entrega final.

OAuth para Gmail e Microsoft 365, regras automáticas, cadências comerciais por e-mail e relatórios de resposta/conversão exigem etapas adicionais.
