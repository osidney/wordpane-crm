# Financeiro do WordPane CRM

Use o simulador local em http://127.0.0.1:3220 com uma conta de teste. Deixe os envios externos desligados. Confira o painel em 1440, 1024, 768, 390 e 320 pixels.

1. Abra `/recorrencias`. Confira o valor recebido das faturas que vencem no mês e selecione **Ver recebimentos**. A lista deve abrir em **Recebidas** com o filtro **Vencem neste mês**. A carteira geral considera todos os vencimentos.
2. Na visão geral, confira **A receber** e **Em atraso**. Os atrasos já fazem parte do valor a receber. Pagamentos a compensar, cancelados e estornados ficam fora do recebido. Abra uma linha de vencimento e confira a origem, o valor e o link para o registro, quando disponível.
3. Abra `/recorrencias?situacao=overdue` pelo atalho antigo. Confira a seleção **Em atraso**. Combine origem, tipo e período. Ao abrir um pedido, confira o número e a loja em **Cardápios e pedidos**. Uma cobrança que também tenha sido vinculada por ID deve aparecer uma única vez.
4. Use **Nova cobrança** para selecionar um cliente com duas negociações. Confira os dados de cada uma por **Trocar negociação** e feche a janela antes de emitir.
5. Em **Assinaturas**, abra as faturas de um serviço e siga o [roteiro de importação](asaas-import.md). Em **Mais → Vínculos do Asaas**, valide a prévia de uma cobrança individual e a confirmação ao parar de acompanhá-la. Cancele ambas as ações. Confirme que nenhum registro mudou.
6. Em **Lembretes**, edite as mensagens de antes e depois do vencimento e confira a prévia sem salvar. Em **Notas fiscais**, teste a busca, abra a criação de uma nota e volte ao histórico. Verifique **Mais → Configuração fiscal**.
7. Repita com um perfil de leitura. Valide que o menu respeita os módulos habilitados e as permissões. Um operador sem acesso a uma conversa privada não deve receber dados da negociação, nem abrir as faturas correspondentes por link direto.
8. Em **Cobranças**, espere os indicadores carregarem e abra **Mais**. Confira que cada opção do menu fica visível e clicável sobre os cartões, inclusive no celular. Clique em **Atualizar dados** e confirme que o menu fecha e a lista atualiza sem aplicar um filtro de cartão. Abra de novo, pressione **Esc** e confira se o foco voltou a **Mais**.

Os testes de banco de `finance-scope`, `finance-food-postgres`, `asaas-postgres` e `recurring-recipient` exigem PostgreSQL temporário local migrado, banco com o prefixo `qa_asaas_` e `ASAAS_POSTGRES_TEST=1`. A suíte `fiscal-postgres` usa `FISCAL_TEST_POSTGRES=1` e cria seu próprio banco descartável.
