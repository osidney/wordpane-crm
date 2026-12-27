# Painel de negócios e carteira jurídica

Use uma instalação de demonstração com Agenda e os módulos desejados ativos. Prepare um contato com registros em mais de uma área e uma segunda conta sem acesso a esses registros.

1. Com dois ou mais módulos ativos, abra o Painel de negócios pelo cabeçalho e por Configurações → Módulos. Confira que não há módulo inativo nem módulo sem permissão. Uma conta com acesso somente a um catálogo não deve receber o histórico de Contatos.
2. Entre em Histórico por cliente. Pesquise por nome e telefone, abra o contato e retorne pela Caixa de entrada. Ao alternar rapidamente de conversa, confira que os registros da conversa anterior não aparecem. A conta de uma agência deve aparecer separada de seus projetos.
3. Na Agenda, filtre pelo módulo e pela situação, salve a preferência e abra o próximo período. Confirme os destinos de pacotes, matrículas, turmas, pedidos, entregas e renovações de contratos. A sessão de Estéticas deve aparecer uma única vez. Uma proposta comum não deve entrar na consulta de Agro.
4. Em Advocacia, crie uma triagem. Veja a ficha e consulte o novo caso em Sob minha gestão. Use a busca por título e cliente, altere a etapa e teste uma página seguinte. Um membro sem acesso não deve ver o caso na carteira, nos totais, no painel ou na Agenda.
5. Cadastre um prazo com data interna anterior à data oficial. A fila Com prazo vencido deve usar o primeiro vencimento e excluir o prazo após a conclusão. A confirmação continua sob responsabilidade da equipe.
6. Verifique a 320, 390, 810, 1080 e 1460 px. Acesse filtros e botões pelo teclado, com foco visível, e confira que as ações não se sobrepõem aos títulos.

## Revisão do painel integrado

- Com um módulo ativo para o perfil, abra o módulo e Configurações → Módulos. Não deve haver atalho para o painel. O endereço /negocios deve levar ao módulo e o histórico direto de um contato autorizado deve continuar acessível. Repita com dois módulos ativos mas só um permitido ao perfil.
- Com dois módulos disponíveis, consulte Programação. Compare o total e os nomes com a Agenda no fuso da empresa. Pesquise pelo responsável ou cliente sem acentos, combine com o módulo, clique em Hoje e em Requer atenção. Confira a segunda página e abra a ficha pelo compromisso.
- Em Histórico por cliente busque um telefone com parênteses e hífen. Confira o acesso à próxima página de contatos, a escolha de outro contato pelo celular e a recusa de contato arquivado, simulado ou de outra empresa.
- Em Cardápio e Pedidos, consulte uma loja com pedidos de várias origens. Filtre pela origem, escolha Fora do prazo e confira que o total e as linhas consideram só os pedidos em operação, pela hora agendada ou prevista. Clique de novo para desfazer o filtro. Abra um pedido, o histórico do cliente e a Agenda. Confira se os filtros voltam com a lista.
- Execute scripts/local/testar-negocios.mjs com as variáveis locais de teste. O roteiro verifica as abas e os indicadores dos módulos já habilitados sem ativar novos módulos. Para a réplica descartável na porta 3238 com todos os módulos, informe o nome de projeto Docker em CRM_TEST_REPLICA.
