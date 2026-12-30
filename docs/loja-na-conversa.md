# Loja na conversa

O atendente pode consultar um pedido, preparar uma resposta e acompanhar a oportunidade sem sair do atendimento. A loja continua responsável por preço, pagamento, estoque, entrega e acesso ao produto.

## Conectar a primeira loja

1. Em **Configurações → Módulos → Lojas integradas**, ative o módulo. Em **Lojas**, conecte uma loja física ou virtual. Para Hotmart, abra **Produtos digitais** e cadastre o recebimento de eventos de compra.
2. Abra **Catálogo** e escolha a conexão. Confira se a autorização da loja permite ler os produtos além dos pedidos.
3. Ative **Mostrar na conversa**. Para Hotmart, informe o **Client ID** e o **Client Secret** do produtor com acesso às ofertas e salve. A chave do webhook é independente. Desligar o catálogo remove essas credenciais da API e mantém a recepção das compras.
4. Confira a quantidade, o horário e o estado da sincronização. Use **Sincronizar catálogo** para antecipar a próxima consulta. Em caso de falha, valide as permissões e tente novamente.
5. Se a empresa quiser sugestões, habilite **Permitir sugestões e links pela IA** apenas nas lojas desejadas. Revise as permissões de catálogo e histórico do agente e o modo de atendimento antes de autorizar respostas autônomas.

A configuração requer um administrador com acesso de escrita às configurações e à Caixa de entrada, sem restrição de conversas. Cada catálogo e a IA começam desativados.

| Plataforma | O que pode aparecer | Ao compartilhar |
| --- | --- | --- |
| WooCommerce | Produtos publicados e variações disponíveis na API | Página pública da loja |
| Shopify | Produtos ativos da loja virtual com URL pública | Página da loja com a variante |
| Nuvemshop | Produtos publicados e suas variações | Vitrine com o identificador da variante |
| Mercado Livre | Anúncios ativos da conta | Anúncio original. Confirme a variação no anúncio. Disponibilidade aproximada |
| Hotmart | Produtos ativos e ofertas com checkout do produtor | Link de pagamento retornado para a oferta. Links de afiliados ficam fora da importação |

Os demais conectores de pedidos continuam disponíveis para consultar vendas. Uma loja pode receber pedidos e ainda estar sem catálogo. Produtos sem endereço público seguro ficam fora do compartilhamento. A sincronização trabalha com até 10 mil itens por conexão, incluindo as variações, e limites de tempo e de requisições. Monitore a data do último sucesso. A rotina tenta renovar o catálogo em intervalos de cerca de 15 minutos. Se a atualização falhar, preserva a última cópia completa e oculta a oferta após uma hora sem atualização válida.

## Atender um cliente

- Abra uma conversa individual na **Caixa de entrada**. Clique em **Loja** ou digite `/produto` no campo de resposta. Grupos, simulações e contatos arquivados ficam fora desse fluxo.
- Em **Produtos**, procure pelo nome ou SKU. Filtre por loja, marque favoritos ou veja os mais enviados nas conversas a que possui acesso nos últimos 90 dias. Os favoritos são pessoais. Confira variação, valor e disponibilidade. Um estoque desconhecido precisa de confirmação na loja.
- Em **Pedidos**, veja os itens, pagamento, entrega e rastreio disponíveis. Use **Ver detalhes** para abrir a ficha e conferir a **Prévia da mensagem**. Quando o CRM não identificar um único comprador, confira a identidade no sistema de origem antes de pedir a um administrador para usar **Buscar pedidos → Vincular pedido pelo número**. Para Mercado Livre, use o vínculo manual. Uma compra já vinculada a outra pessoa não é transferida.
- Para uma recompra, confira o mesmo item na loja. Se houver dúvida sobre a variação, selecione novamente. Em compras digitais, verifique a assinatura, eventual renovação e situação do acesso. Na Hotmart, prefira **Orientar acesso** para um comprador com pagamento confirmado e acesso elegível. O cliente usa a própria conta na área de compras.
- A inserção prepara um rascunho. Revise o texto e confirme o envio pelo canal. Somente um produto pode ser rastreado por mensagem. Envie anexos separadamente. Trocar a conversa preserva os rascunhos separados. Se a oferta mudar ou o rascunho expirar, remova a seleção e escolha novamente. Em caso de falha de rede com resultado incerto, verifique o histórico antes de reenviar.
- Após o envio confirmado, use **Vincular ao funil** para selecionar uma negociação aberta desse contato ou criar outra. O CRM registra o envio na atividade comercial. Essa ação exige permissão de escrita no funil.

## Compartilhar o pedido e a entrega

1. Para uma atualização rápida, clique em **Inserir rastreio** no cartão do pedido. O CRM prepara o número do pedido, a loja, o histórico disponível e o código ou link público de rastreio. Itens e valores ficam de fora.
2. Para incluir os itens e o valor, abra **Ver detalhes**. Quando há rastreio, a opção **Incluir resumo do pedido** começa marcada. Desmarque para compartilhar apenas o rastreio. Sem rastreio, a ficha oferece o resumo diretamente. Em compras digitais, ele traz os dados de acesso e assinatura disponíveis.
3. Confira **Prévia da mensagem** e clique em **Adicionar à resposta**. Revise o texto junto com o rascunho da conversa e envie pelo canal. A abertura da ficha, a consulta de um link e a inserção na resposta não enviam mensagens.

O histórico mostra as etapas informadas pela loja, com data e hora de Brasília quando a origem fornece o horário. O pagamento não comprova o faturamento ou o envio. ✅ identifica uma etapa confirmada, ◯ indica entrega pendente e ⚠️ indica uma ocorrência, como tentativa de entrega sem sucesso. Havendo mais de uma remessa identificada, confira o código de cada volume.

O CRM preserva os eventos recebidos nas sincronizações. A hora de sincronização refere-se à conexão. Não há garantia de atualização em tempo real. Na [Nuvemshop](https://tiendanube.github.io/api-documentation/v1/resources/fulfillment-order), o CRM consulta as remessas disponíveis e revisita em rodízio até três pedidos ativos dos últimos 45 dias por ciclo, além das atualizações da listagem. A cobertura depende das permissões da integração e dos eventos disponibilizados pela transportadora. Se a origem só informar o código, confira a situação no link público antes de prometer um prazo.

## IA e acompanhamento

O copiloto usa o catálogo autorizado como referência. A automação existente continua controlando se o agente pode responder. As sugestões usam os termos da última mensagem, itens disponíveis e, quando permitido, compras anteriores. O agente deve pedir confirmação em caso de ambiguidade. O CRM verifica novamente a oferta ao preparar o link e bloqueia endereços alterados ou escolhas ambíguas. A IA não reserva estoque nem realiza compras.

Em **Meu Dia**, o atendente pode abrir a conversa a partir de pagamentos pendentes de uma hora a sete dias. A estimativa de recompra usa as duas compras pagas mais recentes do mesmo item físico, em dias distintos, com intervalo de 7 a 90 dias. Pagamentos pendentes na loja ou envio recente do mesmo item evitam nova sugestão. Esses avisos não enviam mensagens.

Na **Central de etiquetas**, crie uma regra com o evento **Produto comprado em loja integrada**. Informe trechos do produto, nome da loja ou plataforma. A regra pode aplicar ou retirar uma etiqueta e, quando a classificação mudar, criar uma tarefa com prazo. Vale para pedidos recentes quando o pagamento é identificado e existe um contato elegível. Use as etiquetas para segmentar campanhas e e-mail marketing conforme as autorizações de cada contato. Uma compra não concede consentimento para publicidade.

## Interpretar os resultados

**Resultados → Lojas integradas** permite comparar 7, 30 ou 90 dias de envios confirmados, incluindo envios pela IA, cliques, negociações vinculadas, produtos e compras associadas. O relatório respeita o acesso às conversas.

- Cada link rastreável conta no máximo um clique. Pré-visualizações identificadas são descartadas. O Mercado Livre utiliza o endereço direto, sem medição de cliques. Em desenvolvimento o endereço local não é acessível a clientes externos. Configure a URL pública HTTPS do CRM antes de compartilhar.
- Um pedido pago conta uma vez, no envio correspondente mais recente nos sete dias anteriores à compra. O cruzamento usa o mesmo cliente, loja, identificador do produto e variação quando informada. O clique é opcional. Os pedidos antigos sem identificadores podem continuar visíveis sem gerar atribuição.
- A receita considera o valor total do pedido na moeda da empresa, sem conversão de moedas. Pedidos cancelados ou reembolsados ficam fora do cálculo. A associação indica uma venda após o atendimento e não comprova que a mensagem causou a compra.

Para homologar a integração com uma conta real, use primeiro uma loja de testes, um pedido de teste e um canal controlado pela própria empresa. Consulte o [roteiro de validação](../tests/e2e/loja-na-conversa.md).
