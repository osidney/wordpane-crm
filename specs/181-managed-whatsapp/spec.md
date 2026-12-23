# WhatsApp da área de clientes

A instalação recebe operações autenticadas de ativação e suspensão. A vinculação requer uma única organização, Uazapi habilitada e uma instância confirmada no servidor permitido. A conta Meta e os canais de outras instâncias permanecem intactos. Uma conexão gerenciada mantém sua chave, permissões, grupos e política de sincronização quando reativada.

Validar com PostgreSQL isolado e MANAGED_WHATSAPP_QA=1 em tests/unit/managed-whatsapp.test.ts. Conferir rejeição de outro segredo, repetição, divergência de instância e recuperação do webhook.
