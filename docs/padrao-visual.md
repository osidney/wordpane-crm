# Padrão visual do WordPane CRM

A referência da área interna é o Meu dia. Confira a tela com dados e sem registros, em tema claro e escuro, antes de publicar um módulo.

## Estrutura

- Use `PageHeader` para o título, a descrição opcional e as ações da página. Posicione o título diretamente sobre o fundo de trabalho. Deixe a ação principal à direita quando houver espaço.
- Em módulos de negócios, use `BusinessWorkspace`, `BusinessNavigation` e `BusinessSection`. Nos módulos com barra de navegação própria, aplique `wp-workbar` ao agrupador do título e das guias. A seleção deve usar `aria-current="page"` ou `aria-pressed`.
- Agrupe os filtros antes dos registros. Mantenha o contador ao lado do título com `wp-count`. Reserve o lado direito para ações. Use `EmptyState` com uma ação que o usuário realmente possa executar.
- Use `CrmDialog` para formulários modais. Preserve foco, tecla Escape, mensagens de validação e botões acessíveis no celular. Ações independentes continuam acessíveis sem depender de passar o mouse.

## Editores e telas de configuração

Use o editor de Automações de Instagram como referência para fluxos com várias etapas.

- Mostre o nome, o estado e um resumo curto do alcance da configuração. Agrupe as ações de salvar e revisar no cabeçalho.
- Separe as etapas por assunto em uma barra compacta. No celular, distribua os botões em linhas sem esconder opções. Mantenha o preenchimento ao trocar de etapa e abra a seção correspondente ao primeiro erro.
- Use cartões com ícone da marca, título e ação contextual. Alinhe campos, títulos e textos de ajuda. Permita quebra de links e nomes extensos dentro dos cartões.
- Quando houver simulação, mantenha a prévia ao lado da edição em telas largas e ofereça um atalho até ela no celular. Identifique dados de exemplo, diferencie respostas públicas de privadas e mostre quando a regra não seria acionada.
- Separe o teste da ativação. Antes de iniciar envios reais, permita conferir a conta, os destinatários ou gatilhos e o destino.

## Indicadores

Use `MetricGrid` e `Metric` de `@/components/ui/metric`. Para uma lista de negócios, `BusinessMetric` usa o mesmo componente. Use o valor formatado pelo módulo. Os filhos opcionais mostram a comparação ou o contexto da métrica.

```tsx
<MetricGrid>
  <Metric icon={CalendarDays} label="Previstas" value={total} />
  <Metric icon={Clock3} label="Atrasadas" value={late} tone={late ? "danger" : "blue"} />
</MetricGrid>
```

Para indicadores clicáveis, mantenha o elemento nativo de link ou botão e aplique `wp-metric`. A variável local `--tone` alimenta o fundo, a borda e o ícone. As cores auxiliares usam os tokens `--wp-blue`, `--wp-violet`, `--wp-teal` e `--wp-amber`. A marca usa `--accent`. Sempre acompanhe a cor de um texto significativo.

## Verificação

Confira 390, 1280 e 1500 px. Valide títulos longos, valores monetários, contadores zerados, navegação por teclado e retorno do foco ao fechar um diálogo. Preserve a rolagem horizontal dentro de quadros e tabelas que precisem dela, sem estender a página. Use os tokens do tema em vez de fixar fundos brancos ou fontes.
