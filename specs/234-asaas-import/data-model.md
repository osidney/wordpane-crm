# Persistência

A migração `0257_asaas_subscription_import` mantém a chave de `finance_selection` por organização, ambiente e identificador remoto. Adiciona pagador externo, contato opcional, lote opcional e data do registro. A exclusão de um contato preserva o acompanhamento.

`finance_import` guarda o identificador do lote, organização, ambiente, autor, horário e quantidades por resultado. Não guarda documentos, respostas brutas nem chaves de integração. O histórico e as inserções são gravados em uma transação.

O acompanhamento não cria entradas em `recurring_billing`, nem transforma um contato de serviço em destinatário de cobranças. A leitura de nomes pode atualizar o cache de pagadores sem alterar seus vínculos.
