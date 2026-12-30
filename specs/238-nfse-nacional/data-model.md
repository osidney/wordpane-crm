# Dados

A migração 0263 amplia fiscal_invoice com competência, identificador da DPS, início da operação, evidência de homologação, substituição e cópias criptografadas da requisição e do documento. O JSON criptografado identifica a empresa, a nota e a finalidade. A referência da substituição exige a mesma organização. O índice parcial limita rascunhos concorrentes.

fiscal_signer guarda a credencial criptografada e os metadados de validação. fiscal_dps_counter reserva a sequência em transação com a mudança de estado. fiscal_audit registra ator, ação e estado sem certificado ou conteúdo fiscal. fiscal_preferences.automatic_since e commerce_bill.first_paid_at limitam a automação a pagamentos comprovadamente novos.
