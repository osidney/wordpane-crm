# Padrão visual do WordPane CRM

Desde a versão 5.0, use **Meu dia** como referência para painéis, **Contatos** para diretórios, **Funis de vendas** para quadros e a **Caixa de entrada** para fluxos com painéis recolhíveis. Aplique o mesmo padrão às opções internas e às telas de configuração. Confira as variações com dados e sem registros, em tema claro e escuro.

O contêiner `.app-marco` delimita a área autenticada. As regras de `src/app/experience-components.css` usam as cores e fontes definidas para a organização. Para alinhar o conteúdo com as outras páginas, use `--wp-inset` na margem interna e `--wp-gap` entre seções. Não some uma segunda margem às páginas que já recebem esse espaço do contêiner. Os painéis usam `--wp-panel-radius` e `--wp-panel-shadow`.

## Estrutura

- Use `PageHeader` para o título, a descrição opcional e as ações da página. Posicione o título diretamente sobre o fundo de trabalho. Deixe a ação principal à direita quando houver espaço.
- Em módulos de negócios, use `BusinessWorkspace`, `BusinessNavigation` e `BusinessSection`. Nos módulos com barra de navegação própria, aplique `wp-workbar` ao agrupador do título e das guias. A seleção deve usar `aria-current="page"` ou `aria-pressed`.
- Agrupe os filtros antes dos registros. Mantenha o contador ao lado do título com `wp-count`. Reserve o lado direito para ações. Use `EmptyState` com uma ação que o usuário realmente possa executar.
- Use `CrmDialog` para formulários modais. Preserve foco, tecla Escape, mensagens de validação e botões acessíveis no celular. Ações independentes continuam acessíveis sem depender de passar o mouse.

### Navegação e listas

- O `PageHeader` principal já inclui o sino de atividade. Use somente um por página. Nas seções internas, use títulos de segundo nível. Posicione os filtros junto da lista e mantenha um único caminho de volta em cada nível.
- Use `GroupedNavigation` para agrupar várias opções. Nas abas horizontais, preserve o realce de texto ao passar o mouse e o sublinhado na aba selecionada. O foco por teclado precisa ser visível em ambos os estados.
- Reutilize `PageControls` para anterior, próxima e números de página. Deixe a rolagem horizontal no quadro ou na tabela. Mantenha filtros, seleção e etapa ao alternar a visualização da mesma lista.
- Em áreas com painéis laterais, preserve o registro e o texto em edição ao recolher o painel. Em telas estreitas, apresente os detalhes em um diálogo com título, botão de fechar e retorno de foco. Guarde preferências de visualização por organização e usuário, separadas dos dados do contato.
- A quantidade de itens deve vir da origem. Quando um canal informar apenas que há mensagens pendentes, use o indicador de não lida sem atribuir uma contagem. Use texto acessível para o canal e a situação.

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

Siga o [roteiro de verificação no simulador](../tests/e2e/experiencia-5.md). Confira 320, 390, 768, 1024, 1280 e 1664 px. Valide títulos longos, valores monetários, contadores zerados, navegação por teclado e retorno do foco ao fechar um diálogo. Preserve a rolagem horizontal dentro de quadros e tabelas que precisem dela, sem estender a página. Use os tokens do tema em vez de fixar fundos brancos ou fontes.
