# Formulários e funis

1. No CRM local com o módulo ativo, crie um orçamento a partir de Modelos e arraste Empresa ao topo. Confira o editor no celular e no desktop.
2. Escolha uma etapa aberta e um responsável. Publique, abra em sessão anônima, envie dados fictícios e confira a resposta vinculada, a negociação e a próxima ação.
3. Confira que o envio incompleto é recusado. Verifique a captura de utm_source pelo código de incorporação e pop-up.
4. Salve uma mudança de título como rascunho e confirme que o site mantém o título publicado. Pause e confira que o link deixa de responder com o formulário.
5. Envie duas vezes o mesmo identificador por webhook. Confira uma única resposta e revogue o webhook temporário.
6. No Pipeline, rejeite nome vazio, duplicado ou acima de 60 caracteres. Renomeie um funil de teste, recarregue e confira o nome com filtros ativos em 320, 390, 820, 980, 1100, 1280 e 1440 px. Restaure o nome por Configurações.
7. Publique um formulário descartável. Em Seus formulários, clique na lixeira, cancele e confirme que o link permanece ativo. Com a lista aberta, envie uma resposta de outra janela e tente excluir. Confira o conflito, atualize a lista e confirme a exclusão com a contagem correta. Recarregue, confira que o link retorna 404 e que o contato e a negociação permanecem. Verifique que um webhook externo não pode ser excluído pela rota do editor.
8. Na lista, passe o mouse sobre o nome e navegue até ele com Tab. Confira o sublinhado, o fundo transparente e o alinhamento em 390 e 1440 px. Abra o editor pelo nome e confira o retorno à lista.
9. Com o CRM aberto, envie um formulário fictício com telefone e e-mail inéditos. Verifique o aviso Novo lead no funil, o nome do contato e o destino em Meu dia. Repita o identificador de envio e confira que apenas um aviso aparece. Abra a negociação e recarregue a página. A leitura deve persistir apenas para o usuário atual.
10. Reenvie o telefone com outro e-mail e novo identificador. Para administrador com acesso, abra Revisar vínculo e verifique as correspondências. Vincule ao contato original e confira que a pendência desaparece sem repetir a entrada. Confira que um atendente sem acesso à configuração não recebe a revisão. No banco local de demonstração, execute tests/e2e/funnel-notices.sql para validar restauração e trocas de etapa e funil.
11. Abra uma negociação no desktop e no celular. Em Atendimento, Comercial e Ficha e Notas, confira que há um único botão Remover do funil no final da guia. Abra a confirmação e cancele nas três guias. Verifique que a negociação permanece no quadro.
