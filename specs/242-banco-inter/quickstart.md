# Como configurar o Banco Inter Empresas

1. Aplique a migração 0265 junto com a versão 6.13.0 e mantenha uma URL pública HTTPS para o CRM. Ative **Configurações → Módulos → Banco Inter Empresas**.
2. Em **Configurar conta**, selecione **Sandbox**. Use as credenciais de teste da aplicação Inter Empresas com as permissões `boleto-cobranca.read` e `boleto-cobranca.write`. Informe o Client ID, Client Secret, certificado e chave privada da aplicação. Se houver várias contas na aplicação, informe a conta corrente correta. Teste e salve a conexão. O certificado de integração bancária é separado do A1 fiscal.
3. Registre o webhook se estiver livre. Quando outra integração já o utiliza, o CRM preserva esse endereço e consulta periodicamente as cobranças. O servidor deve manter as rotinas em segundo plano ativas.
4. Em **Financeiro → Banco Inter → Nova cobrança**, escolha o contato, confira CPF ou CNPJ, nome e endereço e preencha a descrição, valor e vencimento. Revise antes de emitir. Em produção, uma vez aberta a cobrança, confira o destinatário e use o botão de WhatsApp ou e-mail para revisar e enviar o link.
5. Para habilitar o Pix, mantenha uma chave cadastrada na conta do Inter. A fatura exibe apenas os meios que o banco retornar. Se ela ficar indisponível por falha ou atraso na atualização, use **Atualizar situação** e confira o vencimento antes de compartilhar. Nunca refaça uma emissão em análise sem conferir a referência no Inter.
6. Para serviços, ative **Notas fiscais**, configure o **Emissor Nacional**, o A1 e os dados fiscais. Valide em homologação. Ao receber o pagamento, acesse **Preparar NFS-e** na cobrança real ou selecione o pagamento no módulo fiscal do mesmo ambiente. Confira o tomador na ficha de faturamento, o serviço e a tributação e confirme a emissão. A baixa sozinha não envia uma nota.
7. Após a homologação bancária e fiscal, configure as credenciais de produção separadamente. A mudança do ambiente de emissão não encerra cobranças anteriores. Desconectar a conta não cancela boletos no Inter.

Em **demonstração local**, a conexão com o banco fica bloqueada. A fatura de demonstração não tem códigos válidos, compartilhamento externo nem baixa fiscal.

[Documentação oficial da cobrança com Pix](https://developers.inter.co/references/cobranca-bolepix)
