# Agendamento por conversa

Use uma organização de teste com Agenda habilitada, canal simulado em modo automático e um agente autorizado a agendar com confirmação automática. Configure o fuso de São Paulo, três sugestões por mensagem e intervalos de 45 minutos. Deixe os primeiros horários livres no sábado a partir das 10h, seguidos de dias úteis dentro do prazo permitido.

1. Pergunte “Quais horários disponíveis?”. Confira se o CRM inclui sábado às 10h e opções de outros dias. Nenhuma reunião foi criada.
2. Pergunte “Durante a semana não tem horário?”. Confira se todas as opções estão entre segunda e sexta. Em até 15 minutos da primeira oferta, responda “Pode ser sábado às 10”. Confira uma única reserva às 10h locais e a confirmação na conversa, inclusive com reentrega do mesmo evento de entrada.
3. Em outra conversa, peça “outras opções” e “terça à tarde”. Só devem aparecer vagas reais no período solicitado. Uma pergunta como “sábado às 10?” apenas consulta. Um número escolhe unicamente a opção da última lista.
4. Ocupe a vaga no calendário simulado antes da confirmação ou deixe passar 15 minutos. Confira nova consulta sem reserva automática. Pergunte o preço de um produto cadastrado e confira se o agente responde sobre o produto.
5. No modo com link e texto, refaça a consulta. Confira que o convite é o mesmo e que usar os dois caminhos cria uma única reunião. Ao reagendar, pedir outro período deve manter a reunião original como alvo.
6. Em Agentes de IA, siga o atalho para **Confirmações e lembretes**. Confira o foco após carregar, os intervalos e o atalho para **Meu perfil** sem habilitar envios reais.

## Mais horários pelo WhatsApp

1. Em uma conversa nova, peça os horários disponíveis. Com pelo menos nove vagas, pergunte “Só tem esses horários?” e depois “Tem mais opções?”. Confira que o agente consulta o calendário a cada pedido, apresenta três listas sem horários repetidos e pergunta qual dia ou período o cliente prefere. Nenhuma dessas perguntas cria reserva.
2. Responda “2”. Confira se o CRM reservou uma única reunião no segundo horário da lista mais recente.
3. Em outra conversa, restrinja a busca a “sábado de manhã” com apenas três vagas. Pergunte “Só tem esses horários?”. O agente deve informar que não encontrou outras opções no período e perguntar a preferência sem oferecer novamente as três vagas. O número “1” isolado não deve confirmar uma reserva antiga.
4. Repita o passo anterior e responda “Prefiro terça depois das 15h”. Verifique o dia e a hora de cada sugestão e confirme que o agente atende à restrição também ao receber “mais opções”.
5. Repita o esgotamento. Dentro do prazo original, confirme por dia e hora da última lista e confira a disponibilidade no momento da reserva. Repita depois de 15 minutos e confirme que nenhuma reserva foi feita com a oferta vencida.

## Escolha de um horário na conversa

1. Use um canal de teste com horários disponíveis na segunda às 17h30, 18h15 e 19h. Solicite horários, depois pergunte “Na segunda tem horário mais tarde?”. Com as opções de 18h15 e 19h na tela, envie “Marca na segunda às 19”. Confira uma única reunião às 19h e a mensagem de confirmação.
2. Em outro teste com a vaga livre, pergunte “Segunda às 19?”. Confira uma única sugestão. Envie “Pode ser esse horário msm?” e confirme que a pergunta não criou uma reserva. Responda “Pode ser esse horário msm” e confira a reunião.
3. Com duas vagas na última lista, envie “Esse mesmo” ou responda “1” citando uma lista anterior. Confira o pedido de esclarecimento e a ausência de reserva. Envie “2” sem citação e confira a segunda vaga da última lista.
4. Repita o esclarecimento e aguarde vencerem os 15 minutos desde a oferta original. A resposta por número deve renovar a consulta sem criar reunião. Repita com a vaga ocupada por outro contato e verifique que o CRM não agendou uma alternativa por conta própria.

## Link de agendamento e preferências

1. Ative a Agenda interna e use um contato com negociação principal ativa, fora do Laboratório, em um canal de teste. No agente, selecione **Horários e link**. Confira a primeira lista e o convite de 24 horas. Na Uazapi com botões ativos, confira **Ver horários**. Nos demais canais, confira a URL.
2. Peça “Próximos horários”, “Outro dia”, “Tem algo mais cedo?” e “Mais opções”. Confira que nenhum horário já sugerido é repetido, que as datas respeitam as preferências e que o convite não aparece outra vez. Consulte uma data e hora específicas com uma pergunta e confira que não houve reserva.
3. Peça “Pode mandar o link novamente?”. Confira o mesmo convite e a validade original. Volte a pedir horários, escolha pela conversa e abra o link. A página deve exibir a reserva existente. Repita escolhendo pela página e confirme que a conversa não duplica a reserva.
4. Teste **Link quando solicitado**, **Somente por mensagem** e **Link individual primeiro**. Peça o link da sala e o de pagamento separadamente. Nenhum deles deve iniciar o agendamento.
5. Sem negociação ativa, confirme a alternativa por mensagem. Com a Agenda desativada, confira que nenhum convite é emitido e que os convites já enviados não permitem consultar vagas nem reservar. Simule uma falha do Google Agenda para verificar que a resposta não divulga horários sem confirmação de disponibilidade.

## Reservas e acompanhamento

Use uma organização de teste com SMTP e canais simulados. Defina a URL do CRM com HTTPS e ative os botões. Configure a política de alteração e cancelamento do agente.

1. Com um contato que tem e-mail no diretório, confirme uma reserva pela conversa. Confira um envio em cada canal e o endereço mascarado na resposta. Abra o convite, confira o fuso e o arquivo de calendário. As notas internas ficam no CRM.
2. Simule uma recusa do SMTP. Confira a reserva e a mensagem na conversa sem promessa de envio. Em **Agenda**, abra o histórico e confira a orientação de falha. Repita com um timeout da Uazapi e confira que a mensagem de texto não é reenviada.
3. Com a solicitação de e-mail ativada e contato sem endereço, responda à pergunta da IA com um e-mail em até 15 minutos. Confira o cadastro e um convite. Repita com uma mensagem intermediária ou um endereço já cadastrado e confira que o campo continua intacto.
4. Crie outra reunião manualmente e confira que o envio automático começa desmarcado. Marque-o e confira que o convite não fica pronto para enviar uma segunda vez no compositor.
5. Configure os lembretes. Após um reagendamento, confira que o convite atualizado preserva o identificador do evento, que links do horário anterior são recusados e que lembretes vencidos não se acumulam. Abrir o link sem confirmar a ação não modifica a reserva.
6. Confira presença via link, depois marque comparecimento ou falta na Agenda. Verifique o mesmo registro na Caixa de entrada, no Meu Dia e nos Resultados. Configure etapas automáticas e confira que outro negócio do mesmo cliente não se move.
7. Repita com conversa de laboratório, grupo e usuário de outra empresa. Nenhum deles deve receber o convite individual nem acessar detalhes de outra conta.
