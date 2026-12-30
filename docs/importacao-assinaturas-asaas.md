# Importar assinaturas do Asaas

Abra **Financeiro → Assinaturas → Importar do Asaas** com um perfil que possa operar o Financeiro. Também há um atalho em **Cobranças → Vincular serviços ou cobranças do Asaas**.

## Primeira consulta

Confira a conta em **Configurações → Módulos → Cobranças Asaas**. A chave precisa permitir a [consulta de assinaturas](https://docs.asaas.com/reference/listar-assinaturas). A leitura de clientes permite identificar pagadores. A [leitura de cobranças](https://docs.asaas.com/reference/listar-cobrancas) permite consultar faturas e alimentar o extrato. Confira se está no ambiente esperado antes de selecionar os serviços.

1. A lista inicial traz até 25 assinaturas. Para uma carteira com 19, revise o lote inteiro antes de confirmar. O assistente distribui os registros em páginas e oferece a opção de carregar mais quando houver resultados adicionais no Asaas.
2. Busque por cliente, serviço ou ID nas assinaturas carregadas. Se tiver o número de **uma fatura**, digite-o e clique em **Buscar fatura no Asaas**. O CRM compara os números das cobranças em grupos de até 100 e consulta a assinatura indicada pelo Asaas. Se a busca ainda for parcial, avance para o próximo grupo. O código numérico da assinatura exibido no painel pode ser diferente. Não acrescente `sub_` ao número.
3. Em **Prontas**, confira as correspondências por vínculo do pagador ou CPF/CNPJ único. Apenas as ativas com correspondência segura vêm marcadas na primeira consulta. Abra os detalhes para trocar a escolha. **Já no CRM** identifica as assinaturas que o Financeiro acompanha.
4. Em **Revisar contato**, pesquise o cadastro por nome ou telefone. Você pode acompanhar uma ou várias assinaturas sem contato. Essa opção também serve para quem opera o Financeiro sem permissão de alteração no diretório. Em caso de divergência com um vínculo existente, confira o pagador antes de associar o serviço.
5. Clique em **Conferir seleção**. Confira a quantidade em todas as páginas, os serviços e o valor mensal equivalente das assinaturas ativas. Clique em **Confirmar vínculos** com a quantidade indicada. Cada lote comporta até 100 assinaturas.
6. O relatório mostra inclusões, duplicidades e falhas. Use **Atualizar do Asaas** para rever registros alterados e **Histórico de importações** para consultar os últimos dez lotes do ambiente ativo. Se a conexão cair durante a confirmação, confira o histórico antes de repetir.

## Depois da importação

- O mesmo cliente pode ter vários serviços. O vínculo vale para a assinatura individual. O CRM mantém o cadastro fiscal, os destinatários de mensagens e os lembretes existentes.
- O Financeiro consulta o Asaas para exibir situação, valores, vencimentos e faturas. Os indicadores de receita recorrente acompanham as ativas. O extrato alimenta os indicadores financeiros de Resultados. Um aviso identifica consultas parciais.
- A importação só consulta o Asaas. Não emite novas cobranças, não cria nova recorrência e não dispara mensagens.
- Para acompanhar alterações de descrição, configure os [eventos de assinatura](https://docs.asaas.com/docs/eventos-para-assinaturas) no webhook da conexão, com o token do respectivo ambiente. Os dados financeiros são relidos ao atualizar o painel.
- Para deixar de acompanhar um registro externo, abra **Cobranças → Vincular serviços ou cobranças do Asaas → Desvincular do painel**. A assinatura continua no Asaas.
- O CRM só sugere contatos visíveis e ativos. Se a leitura dos dados criptografados for incompleta ou a comparação passar de 5 mil perfis, a busca preserva os vínculos confirmados e solicita revisão dos demais.
