# Plano do briefing comercial

## Verificação constitucional inicial

- Isolamento por organização e acesso pela ficha de prospecção ou pela negociação autorizada.
- Reutilização de Postgres, worker de prospecção, Apify e provedor de IA. As chaves ficam no servidor e o fluxo depende dos módulos já habilitados.
- Confirmação de custo, idempotência e reconciliação de execução antes de iniciar outro Actor.
- A síntese usa dados públicos limitados e retorna dados estruturados para a preparação da abordagem pelo vendedor.

## Fase 0 · Integrações

Reutilizar o Actor Google Search, a política de orçamento e o monitoramento de execuções Apify. Usar o mecanismo existente de geração estruturada para o briefing em português.

## Fase 1 · Modelo e navegação

Armazenar as execuções na empresa da Prospecção com serviço, estado, fontes e resultado. Exibir um diálogo compartilhado na ficha e na negociação do Pipeline. Fatos, sugestões e fontes têm apresentação própria. Listar o histórico com links seguros e estado de processamento.

## Verificação constitucional após o desenho

- Adicionar a migração ao diário do Drizzle e usar a fila do módulo. A solicitação tem identidade estável e o worker registra a execução do fornecedor.
- Validar na aplicação a identidade da empresa e as referências produzidas pela IA. Renderizar trechos como texto e restringir links a URLs web públicas.
- Reaplicar as permissões de Prospecção e Pipeline ao ler os dados vinculados. O briefing contém apenas dados públicos e sugestões comerciais.
- Executar testes com fontes simuladas e confirmar a interface com dados de demonstração.
