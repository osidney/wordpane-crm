# Cardápio na conversa

## Preparação em ambiente isolado

- Ative Cardápio e Pedidos, deixe Lojas integradas desligado e publique duas lojas com produtos diferentes. Cadastre uma pizza com tamanho, segundo sabor e grupo de adicionais obrigatórios, uma bebida e um produto indisponível.
- Use um atendente com permissão de operação na Caixa de entrada e em Cardápio e Pedidos e leitura de Contatos. Abra uma conversa individual de teste com transporte simulado, fora do Laboratório e com IA pausada.
- Use pedidos fictícios desse contato, outro contato da mesma loja e outra organização. Inclua um Pix pendente e outro já pago. Desative disparos externos, cobranças e notificações reais.

## Testes da equipe

1. Abra **Cardápio** na faixa da conversa. Feche e reabra pelo atalho **/cardapio**. Verifique em janela larga e no celular a busca por nome sem acentos, as categorias, as fotos e o estado da loja. O painel abre mesmo com Lojas integradas desligado.
2. Escreva uma saudação e escolha dois itens em **Lista**. Ao inserir na resposta, a saudação permanece, o link abre a seleção da loja e nenhuma mensagem é disparada. Remova a seleção. Em **Link**, confira que o portal completo abre na loja escolhida.
3. Em **Sacola**, escolha tamanho, dois sabores e adicionais. Verifique o bloqueio de opções obrigatórias, a edição e o limite de quantidade. Insira a sacola e confira o subtotal sem frete. Alterar o preço na loja antes de inserir exige revisão. A abertura do link não conclui um pedido.
4. Em **Pedidos do cliente**, confira **Repetir pedido**. O rascunho usa valores atuais e não copia observações anteriores. Confira que um produto indisponível impede repetição incompleta. Em **Inserir andamento**, confira horários, cancelamento, etapas pendentes e retirada sem etapa de entrega. **Inserir pagamento** só deve aparecer para Pix ou cartão ainda pendente. Se já tiver sido pago em outra tela, a preparação deve falhar.
5. Em conexão Uazapi simulada com URL HTTPS, abra **Revisar com botão no WhatsApp**, confira o botão, feche a janela sem enviar e preserve o texto. Em canais sem esse recurso confira o rascunho de texto com link. Nenhum teste requer envio real.
6. Alterne loja e conversa enquanto uma preparação estiver em andamento. Nenhum item ou link deve aparecer no outro contexto. Valide que grupos não mostram o painel, quem não lê Contatos não vê pedidos, perfis de leitura não inserem links e conversas sem autorização não retornam dados pela API.
7. Ative Lojas integradas. Confira **Pedidos**, **Loja** e **Cardápio** na mesma faixa e os atalhos **/produto** e **/cardapio**.

## Agente e Copiloto

1. Ative IA na loja e selecione **Consultar catálogo** e **Cardápio e Pedidos** nas permissões de um agente em modo Copiloto. Use uma conversa individual de WhatsApp simulada. Peça o cardápio e, em seguida, um complemento para um item do cardápio. As sugestões devem combinar com itens disponíveis, sem inseri-los na sacola.
2. Em uma única loja ativa para IA, solicite um item com nome, tamanho e quantidade inequívocos. Revise a resposta pendente sem aprovar. O CRM ainda não cria sacola nem envia mensagem. Com transporte simulado, aprove a resposta original e confirme a criação apenas de uma sacola revisável pelo cliente.
3. Entre geração e aprovação, pause a loja, altere o preço ou remova a permissão. O turno antigo deve ser invalidado. Em pedidos com itens ambíguos, adicionais obrigatórios ou restrições, não deve ser montada uma sacola parcial.
