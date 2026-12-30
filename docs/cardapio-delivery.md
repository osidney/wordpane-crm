# Cardápio e Pedidos no WordPane CRM

## Preparar a loja

1. Em **Configurações → Módulos**, habilite **Cardápio e Pedidos**. Abra `/cardapios`, crie a loja e configure nome, fuso, horários, tempo de preparo e capacidade. Deixe a publicação desligada até revisar o cardápio.
2. Cadastre categorias e itens. Use uma imagem HTTPS e informe o custo base se quiser estimar a margem. Um combo usa os grupos de opções do produto. Em pizzas, marque os sabores da mesma categoria, com nomes de tamanhos iguais. O cliente escolhe uma borda e os adicionais do primeiro sabor. O preço considera o sabor mais caro naquele tamanho.
3. Em **Entrega**, configure as faixas de CEP e as taxas. Havendo sobreposição, a faixa mais específica é consultada primeiro. Cadastre os entregadores da loja. Na configuração, habilite retirada ou defina a quantidade de mesas. Gere e imprima o QR de cada mesa. O número é uma referência de atendimento, sem validação de presença física.
4. Configure uma forma de pagamento. Para testar sem movimentação, escolha pagamento local e deixe Pix, cartão, notificações e campanhas desligados. Publique a loja, abra o link e faça um pedido.
5. Para personalizar o endereço, configure o DNS e o encaminhamento HTTPS no seu provedor, incluindo o Host original. Na aba da loja, copie o TXT de verificação. O CRM verifica o TXT ao receber acesso pela raiz do subdomínio. O domínio principal do CRM continua reservado ao login. A configuração de SSL e do proxy é externa.

## Atender pela Caixa de entrada

Com permissão em Caixa de entrada e Cardápio, abra uma conversa individual e escolha **Cardápio** ou digite **/cardapio**. Se houver mais de uma loja, confira o nome da loja selecionada.

- **Lista** prepara uma seleção com os preços e o link. **Link** compartilha o cardápio completo. **Sacola** permite selecionar quantidades, tamanhos e adicionais. Revise o texto no campo de resposta e envie pelo canal. Onde o editor interativo Uazapi estiver disponível, é possível usar um botão.
- **Pedidos do cliente** exige acesso aos contatos. Insira um resumo com o andamento ou o link de pagamento pendente. Ao repetir, as opções são verificadas novamente e as observações anteriores ficam de fora.
- Links de seleção e sacola valem 24 horas. Depois o portal ainda permite iniciar outra compra. O pedido só é vinculado automaticamente à conversa quando o telefone corresponde ao contato de origem. Para pedidos avulsos, confira o cliente antes de usar o vínculo manual.
- O endereço e o histórico do dispositivo só ficam salvos por opção do cliente. O link de acompanhamento é privado. Evite repassá-lo para outras pessoas.

## Pagamento, preparo e entrega

O CRM recalcula o preço, o CEP, os adicionais e os descontos antes de confirmar. Um Pix ou cartão exige CPF/CNPJ e configuração Asaas na loja. O portal prepara o pagamento no acompanhamento. O cartão é digitado na [fatura hospedada pelo Asaas](https://docs.asaas.com/docs/cobrancas-via-cartao-de-credito). Configure a integração e o webhook no ambiente correspondente. Valide em sandbox antes da conta de produção.

A confirmação é conferida pelo CRM com o provedor. A validade operacional do pedido pendente é de 20 minutos. Recebimento após expiração ou cancelamento exige revisão com a loja. Cancelar o pedido localmente não executa automaticamente um estorno no Asaas. Pedidos iFood seguem a integração do marketplace.

Em **Pedidos**, alterne entre quadro e histórico. O quadro atualiza a cada 10 segundos e oferece tela cheia e impressão. Inicie o preparo, marque como pronto, indique o entregador se necessário e despache. Retirada e mesa não têm etapa de entrega. Registre manualmente pagamentos no local antes de concluir. A Agenda e o Meu Dia aproveitam os horários do pedido conforme permissões. Os avisos transacionais exigem ativação na loja e conversa WhatsApp vinculada e válida.

## Fidelidade e retorno

- O cupom pode ser percentual, em reais ou de entrega grátis. O servidor verifica a loja, o mínimo e a validade. As compras devem manter algum saldo a pagar.
- Para cada real inteiro elegível, a loja escolhe quantos pontos conceder. Cada 100 pontos correspondem a R$ 1. O crédito combina os pontos com o cashback de uma compra concluída e paga. O cliente usa o link ou o histórico daquele pedido e confirma o mesmo telefone. A parcela utilizada volta a ficar disponível se o novo pedido for cancelado.
- A etiqueta é aplicada ao contato vinculado ao concluir. O lembrete de sacola é opcional, uma vez por contato em 24 h. Requer Campanhas, autorização do contato, conversa recente e uma sacola efetivamente enviada e aberta há pelo menos 30 minutos. Considera a loja aberta entre 9 h e 20 h no fuso dela.
- As campanhas são rascunhos para revisão. Aniversariantes correspondem ao dia local. Recompra usa a última compra de 7 a 30 dias e reativação usa mais de 30 dias. Revise o remetente, o público, o modelo e a autorização antes de agendar.
- Para a IA, ative a opção na loja, autorize **Consultar catálogo** e selecione o módulo em **Consultar módulos do negócio**. Na conversa individual de WhatsApp, o agente pode sugerir complementos e preparar uma sacola para pedidos claros. No Copiloto, o atendente aprova a resposta. A confirmação da compra é sempre do cliente.

## Interpretar os resultados

O período é de 30 dias. Links criados incluem rascunhos. Aberturas são registradas quando a página fica visível no navegador. Pedidos e pagamentos do funil contam links distintos. Recuperados contam compras pagas após o lembrete. A recorrência considera telefones com mais de um pedido válido por loja. A margem é uma estimativa da receita paga menos a taxa de entrega e os custos base informados para todos os itens do pedido. Os adicionais não têm custo próprio. Não inclui comissões, taxas financeiras ou despesas gerais.
