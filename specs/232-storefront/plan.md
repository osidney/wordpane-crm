# Implementação

1. Reutilizar as conexões de pedidos, mantendo as credenciais do produtor separadas do webhook. Consultar em segundo plano e substituir o catálogo apenas depois de validar todas as páginas.
2. Exibir o painel lateral ou a folha móvel dentro da Caixa de entrada e usar o editor e o canal existentes.
3. Preparar o compartilhamento no servidor, reservar de modo atômico e confirmar com a mensagem. Associar a negociação por meio do serviço comum do funil.
4. Aplicar as políticas do agente, classificar compras, calcular oportunidades de recompra e mostrar as métricas por empresa.
5. Aplicar as migrações aditivas no início da aplicação. Antes de liberar uma loja, testar as permissões da API. Para interromper novas recomendações, desligar IA ou catálogo nessa conexão. Desligar o catálogo também interrompe redirecionamentos por ele gerados.
