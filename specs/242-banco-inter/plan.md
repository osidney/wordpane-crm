# Implementação

1. Registrar o módulo Financeiro e a migração 0265. Manter desativado nas instalações existentes.
2. Validar certificado e chave da aplicação Inter, autenticar via OAuth e mTLS em hosts fixos, consultar a configuração do webhook e preservar integrações de terceiros.
3. Reservar a operação em transação curta e emitir fora dela. Consultar o código de solicitação ou localizar a referência, com fila persistida no PostgreSQL. Reaproveitar o ciclo de atualização do Financeiro.
4. Liberar a fatura pública assinada somente após validação. O botão de envio abre o WhatsApp ou o aplicativo de e-mail com o texto para conferência.
5. Oferecer o pagamento confirmado no fluxo de emissão nacional. Conferir novamente os dados ao preparar e ao reservar a DPS.
6. Validar com transporte simulado, PostgreSQL descartável e demonstração local. Homologar com conta de testes do Inter antes de liberar aos clientes.

[Referência da API Cobrança v3](https://developers.inter.co/references/cobranca-bolepix)
