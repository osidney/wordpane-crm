# Formulários e webhooks

Em **Configurações → Módulos**, ative **Formulários e webhooks**. Proprietários e administradores com acesso às configurações podem abrir **Formulários** pelo menu do CRM.

## Criar um formulário para o site

1. Escolha **Novo formulário** ou abra **Modelos** e selecione um exemplo.
2. No **Construtor**, arraste um campo para a prévia ou clique nele para inserir no final. Para mudar sua posição no celular, selecione o campo e use as setas.
3. Vincule cada campo a um dado do CRM. Mantenha nome e um meio de contato obrigatórios. Campos adicionais precisam de rótulos próprios. Campos ocultos recebem o valor definido pelo administrador.
4. Em **Aparência**, defina título, descrição, botão e mensagem de confirmação. **Visualizar** permite testar a apresentação sem gerar um lead.
5. Em **Automações**, selecione o funil, a etapa aberta e o responsável pela próxima ação. O rodízio usa os membros da organização. A negociação existente mantém sua etapa e uma próxima ação já agendada é preservada.
6. **Salvar** guarda o rascunho. **Publicar** disponibiliza a versão editada. Em **Publicação**, copie o link, o iframe ou o código JavaScript para o site. Use HTTPS no site e no CRM. **Pausar formulário** interrompe novos acessos e envios.

O botão opcional de WhatsApp abre uma conversa por iniciativa do visitante após o envio. O retorno cria uma próxima ação no pipeline. Essas opções não enviam mensagens por conta própria.

## Acompanhar

- **Respostas** apresenta os novos envios em páginas de 20 itens. Se houver conflito entre contatos, use a revisão disponível em **Integrações**.
- **Resultados** usa visualizações da página pública e envios recebidos. Recarregar a página conta como outra visualização. A conversão é a razão entre envios e visualizações. O valor das vendas vinculadas considera a etapa atual das negociações e agrupa os valores por moeda. Uma venda vinculada a mais de um formulário aparece em cada relatório individual e uma única vez no total geral.
- **Integrações** mantém a criação, o mapeamento, a revisão e a desativação dos webhooks externos. Mantenha a URL secreta do webhook no servidor. Para sites públicos, use o código da guia **Publicação**. As respostas anteriores à instalação do construtor não são importadas retroativamente.

Os parâmetros de campanha da URL são capturados pelo link público e pelo código JavaScript. Ao incorporar por iframe direto, passe os parâmetros no próprio endereço do iframe.
