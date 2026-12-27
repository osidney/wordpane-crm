# Atendimentos de Clínicas, Barbearias e Estéticas

Use uma instalação descartável com dois contatos ativos, Agenda e Tarefas habilitadas. Confira as telas em computador e celular com um operador e um perfil de leitura. Teste ainda uma conta sem acesso a Contatos e outra organização com registros diferentes.

## Clínicas e Barbearias

1. Cadastre um profissional com expediente e um serviço com duração de 30 minutos. Edite o preço usando vírgula, pesquise por especialidade e verifique que o cadastro original foi atualizado. Expediente invertido e ausência de dias de trabalho devem retornar um aviso.
2. Selecione cliente, profissional, serviço e data futura. Consulte os horários livres e confirme a reserva. O detalhe deve abrir com o horário e o contato selecionados. Tente reservar novamente o mesmo horário para conferir o bloqueio por conflito.
3. Aplique filtros por dia, situação e profissional. Abra um registro e depois feche os detalhes. Os filtros devem continuar ativos. Abra pela Agenda um atendimento com mais de 30 dias e confira o caminho de volta para o dia do atendimento.
4. Em Clínicas, abra a Recepção, registre o retorno e adicione um pedido de encaixe. O formulário de agendamento deve recuperar o paciente, a preferência de profissional e o tipo de consulta. Volte à fila e vincule a consulta compatível. A remoção da fila requer confirmação.
5. Em Barbearias, registre dois cortes no pacote de um cliente e reserve um deles. Confira um corte livre e um reservado. O pacote não pode ser cancelado com reservas. Confirme que outro contato ou serviço não recebe o saldo. O cancelamento do atendimento libera a reserva. A conclusão consome o corte uma única vez.
6. Verifique preferência e frequência na ficha da barbearia. Consulte as comissões do mês com e sem permissão financeira.

## Estéticas

1. Cadastre um profissional, um procedimento compatível com a duração da Agenda e um modelo de pacote. Pesquise no catálogo pelo nome da sala.
2. Faça uma avaliação, consulte o histórico e abra o mesmo atendimento na Agenda. Assim que concluída, localize a avaliação sem pacote. Inicie a contratação pelo cliente e confirme que só pode selecionar negociações daquele contato.
3. Contrate um pacote que inicia amanhã e vence dentro da janela da Agenda. Confira o início e fim disponíveis para reservar, incluindo o último dia. Saldo esgotado, pacote cancelado, procedimento inativo ou janela incompatível devem impedir a reserva.
4. Confira o histórico do pacote e o retorno para o registro de origem. Crie uma tarefa de retorno duas vezes para a mesma data e o mesmo atendimento com o mesmo usuário. Deve existir apenas uma tarefa com os vínculos de Contato e Agenda. Uma data já passada deve gerar um aviso.

## Permissões

O perfil de leitura pode consultar sem editar. Os atalhos para Agenda, Tarefas, Contatos, Funil e Financeiro respeitam o acesso de destino. URLs com identificadores de outra organização devem informar que o registro está indisponível. Nenhum formulário deve iniciar uma reserva avulsa quando o pacote indicado na URL estiver indisponível.

## Indicadores, retornos e contexto de navegação

1. Em Clínicas e Barbearias, abra **Atendimentos hoje** com uma reserva cancelada e uma confirmada para hoje. A lista deve corresponder ao indicador, sem a cancelada. Abra **Aguardando atendimento** e confira também uma chegada registrada há mais de 30 dias. **Profissionais ativos** deve levar ao catálogo já filtrado.
2. Na Recepção e no acompanhamento da Barbearia, use **Ver pendentes até hoje**. Valide um retorno de ontem, um de hoje e um de amanhã. Os dois primeiros devem aparecer. Agende um novo horário para o primeiro e confirme a saída da lista enquanto a reserva estiver vigente. Feche a ficha e confira a manutenção da busca e do filtro.
3. Em Barbearias, inicie um horário pelo pacote. Troque o dia, abra um atendimento e feche os detalhes. A seleção do pacote deve continuar. Ao escolher um dia depois do vencimento, o agendamento pelo pacote deve ficar bloqueado.
4. Em Estéticas, abra os quatro indicadores e confira seus filtros. Valide que **Atendimentos futuros** não inclui reservas passadas em aberto. Abra uma sessão por um pacote, consulte o histórico e volte aos horários preservando o pacote. Teste um procedimento acima da duração da Agenda. Ele fica disponível para avaliação e indisponível para sessão avulsa.
5. Verifique a leitura de datas e horas no fuso da empresa, inclusive perto da meia-noite. Confira as ações de Agenda com e sem acesso ao calendário. Teste nomes extensos, tema escuro e telas estreitas.
