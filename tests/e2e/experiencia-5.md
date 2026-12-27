# Experiência do CRM 5.0

Usar o simulador local em `127.0.0.1:3220` com a massa de demonstração e o Chrome instalado. Os scripts leem as credenciais locais do arquivo indicado em `WPENV`. O teste da Caixa de entrada abre uma conversa, o que pode marcá-la como lida. Por padrão ele usa Marina Costa. Para selecionar outro contato de demonstração, definir `LOCAL_TEST_CONTACT`.

```sh
node --env-file="$WPENV" scripts/local/testar-caixa-compacta.mjs
node --env-file="$WPENV" scripts/local/testar-padrao-visual.mjs
node --env-file="$WPENV" scripts/local/testar-filtros-contatos.mjs
```

## Conversas

1. Em uma tela larga, verificar busca, filtros e abas. Minimizar a lista com um filtro ativo e navegar pelas fotos com as setas. O canal continua visível. Conferir contagem, ponto para quantidade desconhecida e ausência de indicador quando a mensagem estiver lida. Conferir iniciais quando faltar a foto.
2. Abrir uma conversa com texto, digitar uma resposta sem enviar, ativar o modo foco e pressionar Esc. O rascunho e o contato devem permanecer. Repetir com o menu do CRM recolhido e com os detalhes fechados.
3. Fechar os detalhes, recarregar a página e abrir outra conversa. Verificar as preferências separadamente em outra conta no mesmo navegador.
4. Procurar uma mensagem antiga, inclusive em conversas com histórico longo. Usar Enter e Shift + Enter. Verificar o salto e o destaque. Buscar um texto inexistente e conferir que os controles de navegação ficam desabilitados.
5. Verificar atendimento, comercial, integrações e permissões de etiquetas. Em grupos, verificar identificação dos participantes, ferramentas específicas e ações de agendamento. Em uma conta sem permissão, os controles de edição devem permanecer indisponíveis.
6. No celular, abrir os detalhes, fechar com Esc e verificar o retorno do foco. Conferir a faixa horizontal e a volta à lista completa a partir de uma mensagem, um comentário, um e-mail e uma solicitação do portal. Com o teclado aberto, o campo de resposta precisa continuar visível.

## Contatos e navegação lateral

- No menu lateral, verificar se a busca aparece logo abaixo da marca e se abre também com o menu recolhido.
- Em Contatos, abrir os filtros e conferir o alinhamento de segmento, etapa e etiquetas. Buscar pelo nome e categoria, combinar duas etiquetas, fechar com Esc sem aplicar, aplicar e limpar. Conferir os identificadores na requisição e no link de exportação.
- O teste automatizado usa um catálogo simulado para verificar permissões e a seleção em lote sem alterar dados. Com o catálogo local, conferir também o atalho para gerenciar etiquetas e o retorno ao diretório.

## Área de trabalho

- Conferir Meu dia, Agenda e Tarefas em 320, 390, 768, 1024, 1280 e 1664 px. Conferir o filtro de hoje, troca de período, dias da semana, nova reunião, listas, pesquisa e cronômetro de uma tarefa. Cancelar sem salvar.
- Em Funis de vendas alternar entre quadro e lista, filtrar por um nome sem resultado e limpar. Abrir uma negociação e fechar. Iniciar o cadastro numa etapa aberta e confirmar a etapa inicial sem criar um registro. Conferir que etapas finalizadas não oferecem esse atalho.
- Em Contatos verificar busca, ordenação, etapa, origem, paginação, seleção e ficha. Verificar o acesso à conversa a partir do diretório.
- Em Resultados conferir datas, filtros, legenda e acesso por teclado à evolução de vendas. Comparar um período com vendas e um período vazio. Conferir uma conta sem permissão de contatos.
- Nas demais páginas conferir abas, contraste, cabeçalho, rolagem e controles em modo claro e escuro. Apenas contêineres próprios, como os quadros, devem ter rolagem horizontal.

## Funil de vendas e WhatsApp · 5.0.2

- Em 1440, 1280, 1024, 820, 390 e 320 px, conferir se a barra do funil cabe na largura da página. Abrir Filtros e escolher etiqueta, responsável, prioridade e origem. Conferir o contador após recolher, alternar Atrasadas e limpar tudo. Pesquisar em Lista e voltar para Quadro. Em cards com e sem responsável, nome e data devem iniciar no mesmo eixo. Conferir as etapas pelo seletor no celular.
- Sem `WAME_DIAGNOSTIC_ENABLED`, verificar ausência do botão e rejeição da rota de teste. Ativar a opção no simulador e entrar em Configurações → WhatsApp com perfil de administração. Conferir também a restrição para membro.
- Testar `caminho/invalido` e confirmar rejeição local. Para o caminho de sucesso, interceptar a rota de diagnóstico no navegador e simular os estados de telefone conectado, telefone desconectado, instância bloqueada e webhook desconhecido. Conferir que o campo é limpo, inclusive após fechar e reabrir o diálogo. Não usar credenciais reais no simulador.
