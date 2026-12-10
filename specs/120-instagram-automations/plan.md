# Plano

1. Persistir regras por organização e registros idempotentes dos comentários e respostas no Direct.
2. Normalizar webhooks existentes da Meta e da Zernio. Reusar os adaptadores do Instagram para as respostas e os serviços do funil para as mudanças de etapa.
3. Expor catálogo do módulo, lista, construtor, comentários e resultados com os componentes do CRM.
4. Validar com PostgreSQL e provedores simulados, incluindo falhas, eventos duplicados e escopo da organização.

5. Separar o espaço operacional das configurações e ligar a fila de comentários ao filtro Instagram da Caixa de entrada. Persistir URL de foto quando disponível e texto de resposta pública confirmada, sem exigir esses dados do histórico existente.
