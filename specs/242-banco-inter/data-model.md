# Persistência e isolamento

- `settings_module` ativa `inter` por empresa. A desativação exige que não haja cobranças bancárias abertas, em emissão ou em análise.
- `inter_connection` tem uma linha por empresa e ambiente e uma única conexão ativa para novas cobranças. Certificado, chave e segredos são criptografados com o mecanismo do CRM. A rota de callback deriva da empresa e do ambiente, com apenas o resumo persistido.
- `inter_charge` registra a referência, a intenção de emissão, o contato, o valor em centavos, o vencimento, a situação e o meio de recebimento informado pelo banco. O cadastro do pagador e os códigos de pagamento ficam criptografados. A tentativa e a última verificação bem-sucedida são separadas. O dia informado pelo banco e o instante da confirmação pelo CRM são campos distintos.
- A identidade de uma emissão é única por empresa e solicitação. O identificador bancário é único por empresa e ambiente. Uma resposta ambígua leva à consulta da referência original. A reconciliação exige o mesmo documento, referência, vencimento e valor. O estado pago não é reaberto pelo webhook.
- A nota utiliza `fiscal_invoice.payment_ref` com `inter:<id>`. O tomador precisa ter ficha de faturamento compatível. Não há conversão de pagamento entre empresas, provedores ou ambientes.
