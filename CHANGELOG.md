# Histórico do WordPane CRM

## 6.13.1

- O Meu Dia deixa de exibir o resumo de anúncios de ontem. O proprietário vê uma única pendência em Prioridades se houver falha de sincronização, atraso confirmado superior a 24 horas ou proteção de campanha que exige revisão. O atalho leva à seção correspondente de Marketing.
- A visão geral e a prévia do relatório de Marketing diferenciam ausência de dados de campanhas com investimento zero.
- A Agenda reconhece confirmações pelo dia e pela hora ou pela referência à única opção oferecida. Em caso de dúvida, o agente pede esclarecimento antes de reservar.
- Em Resultados, o gráfico Evolução das vendas mantém as datas, a legenda e a linha do zero dentro do cartão no computador e no celular.
- O módulo opcional Banco Inter Empresas permite emitir boleto com Pix, acompanhar a baixa e preparar a NFS-e para revisão. Ele vem desativado e não altera as cobranças do Asaas.
- O arquivo de instalação automática do Dokploy usa a imagem 6.13.1 por padrão e respeita a versão ou imagem definida pela instalação.

**Atualização a partir da 6.12.7** — A inicialização da imagem aplica a migração 0265 do Banco Inter. Quem já está na 6.13.0 precisa apenas substituir o aplicativo. O módulo bancário exige configuração própria e validação em homologação antes do uso em produção.

## 6.13.0

- Novo módulo opcional Banco Inter Empresas. Crie uma cobrança avulsa de boleto com Pix a partir de um contato ou da opção Nova cobrança no Financeiro. O Asaas permanece disponível. As cobranças do Inter também aparecem nos registros do cliente na Caixa de entrada, conforme as permissões.
- Acompanhe a emissão, compartilhe a fatura por link no WhatsApp ou e-mail e consulte o boleto em PDF. As notificações do banco antecipam a conferência na API. O CRM não aceita uma baixa baseada apenas no conteúdo recebido no webhook.
- Após uma baixa em produção, prepare a NFS-e pelo Emissor Nacional. O CRM confere o pagador e o valor antes de autorizar o envio. A revisão da nota continua obrigatória.
- Aplique a migração 0265 antes de iniciar a aplicação. Ative o módulo em Configurações → Módulos, valide primeiro em homologação e use o certificado do Inter separado do A1 do emissor. A instalação não configura contas nem envia cobranças.

## 6.12.9

- Em Resultados, o gráfico Evolução das vendas mantém a linha do zero, as datas e a legenda dentro do cartão em telas grandes e pequenas. O ajuste preserva os valores e a comparação com o período anterior.
- Atualize apenas o aplicativo. Não há migrações de banco nem alterações de configuração.

## 6.12.8

- O agente entende pedidos como “Marca na segunda às 19” quando o dia e a hora identificam uma única vaga oferecida. Se a última oferta tem uma só opção, “Pode ser esse horário msm” também confirma a escolha.
- Quando a resposta é ambígua, é uma pergunta sobre a opção sugerida ou cita outra lista, o agente pede esclarecimento. A numeração e o prazo da oferta são preservados. O CRM confere a disponibilidade antes de reservar.
- Atualize o aplicativo sem migração de banco ou alteração nas orientações do agente.

## 6.12.7

- O agente pode combinar sugestões com um convite individual de 24 horas para a Agenda interna ou o Google Agenda. O cliente pode pedir o reenvio, alternar entre convite e conversa e confirmar uma única reserva.
- Pedidos de próximos horários, outros dias, novos turnos e horários mais cedo ou mais tarde consultam a disponibilidade novamente e evitam repetir as sugestões recentes. Perguntas sobre uma hora específica apenas consultam.
- O envio e a reserva pelo convite dependem da Agenda ativa. Sem negociação vinculada ou com conector incompatível, o agente pode continuar pela conversa quando tiver acesso aos horários. Convites manuais, grupos e campanhas continuam exigindo Google Agenda.
- Atualize o aplicativo sem migração de banco. No agente, use **Agendamentos → Como oferecer horários → Horários e link** para combinar os canais. Modos explícitos são preservados. Sem modo definido, o convite é enviado sob solicitação.

## 6.12.6

- Ao receber “Só tem esses horários?” ou uma recusa das sugestões, o agente consulta a agenda novamente e oferece horários diferentes dos já mostrados na conversa recente. A quantidade por mensagem continua configurável.
- O agente pergunta qual dia ou período seria melhor. O cliente pode pedir outro dia, outro período ou indicar uma preferência, como “terça depois das 15h”. Se as alternativas acabarem, o agente informa isso sem repetir a lista.
- O número confirma somente uma opção da lista atual. Quando a consulta não traz novas opções, o cliente ainda pode indicar dia e hora da última lista válida, sem prorrogar os 15 minutos originais. A disponibilidade é conferida novamente na reserva.
- Atualize o aplicativo. Esta correção não exige migração nem reconfiguração dos agentes.

## 6.12.5

- A Agenda volta a usar o cabeçalho, a navegação lateral com busca e o botão de retorno a Módulos das demais configurações do CRM. No celular, use o seletor de seções do próprio painel.
- As quatro abas, os horários e a simulação continuam disponíveis. A prévia se ajusta ao espaço do painel sem encobrir os controles.
- Atualize o aplicativo. Os dados e as integrações da 6.12.4 são preservados, sem migrações adicionais.

## 6.12.4

- As configurações da Agenda agora se dividem em **Disponibilidade**, **Reuniões**, **Confirmações** e **Equipe e funil**. Os ajustes das abas podem ser salvos ou descartados juntos. As credenciais continuam com validação e salvamento separados.
- Edite turnos, copie horários para outros dias e confira o calendário em **Ver como cliente** antes de salvar. A simulação consulta a disponibilidade da empresa sem fazer reservas nem disparar avisos.
- Confira exemplos da confirmação por WhatsApp e e-mail, os lembretes e o avanço da negociação no funil. Os atalhos já existentes para lembretes continuam funcionando.
- Atualize o aplicativo. Esta versão não requer migração adicional em relação à 6.12.3 e mantém os horários, provedores e preferências anteriores.

## 6.12.3

- **Agenda → Confirmações e lembretes** reúne os canais de confirmação, o convite de calendário, a mensagem adicional, os horários de lembrete, os avisos da equipe e as etapas de presença e comparecimento do funil.
- Reservas feitas pela IA ou por link usam a conversa e o endereço do contato. O envio por e-mail depende de SMTP ativo. O cliente vê uma indicação com endereço mascarado somente após o servidor aceitar o convite. Sem e-mail, a IA pode pedir o endereço se a empresa ativar essa opção.
- O WhatsApp pela Uazapi pode usar botões de horário, entrada, presença, reagendamento e cancelamento conforme as permissões. A reserva manual oferece confirmação automática opcional. O histórico separa os canais e indica falhas sem reenviar em caso de resultado incerto.
- Agenda, Caixa de entrada, Meu Dia e Resultados distinguem confirmação de presença, comparecimento e falta.
- **Atualização** — aplique a migração 0264 antes de iniciar a versão. Mantenha `AGENDA=on` e confira a URL pública do CRM, o SMTP e as preferências da empresa. A atualização não dispara confirmações retroativas. Os intervalos de lembrete existentes são preservados.

## 6.12.2

- O agente considera dias úteis, fim de semana, datas, turnos e horários antes de limitar as sugestões. É possível pedir outras opções ou escolher pelo dia e pela hora, como em “Pode ser sábado às 10”.
- A escolha pelo número vale para a última lista. O cliente ainda pode escolher por dia e hora uma opção da lista imediatamente anterior enquanto ela estiver válida. A Agenda confere a disponibilidade novamente e solicita nova escolha se a vaga foi ocupada ou o prazo venceu.
- A configuração do agente agora indica onde ativar lembretes para o cliente e avisos para o responsável pela conversa.
- Atualize o aplicativo. A correção dispensa migração adicional e mantém as preferências atuais de lembretes.

## 6.12.1

- O agente automático pode responder mesmo quando o funil recusa um avanço por falta de um campo obrigatório. A resposta precisa ser independente da ação. O histórico identifica a pendência e preserva as ações concluídas.
- Em **IA e automações** do funil, a tela explica que a qualificação do agente preenche **Interesse**. Os demais critérios da ficha continuam obrigatórios.
- Perguntas como “Depende… qual o valor?” consideram a última apresentação. Se houver dúvida entre o preço da solução e o custo de uma conversa, o agente pode pedir essa distinção. Preços recuperados são conferidos no catálogo autorizado.
- Atualize o aplicativo. Esta correção não exige migração adicional nem repete envios ou movimentações anteriores.

## 6.12.0

- O módulo opcional **Notas fiscais de serviço** ganhou o Emissor Nacional com certificado A1 da própria empresa. As integrações com Asaas e Notaas continuam disponíveis.
- O proprietário cadastra o emitente, configura uma série de DPS e valida o serviço em homologação. O sistema exige uma nota de teste autorizada antes de liberar produção para essa configuração. O simulador local bloqueia certificados e envios reais.
- Crie notas avulsas ou vinculadas a cobranças, escolha o modo dos contratos e acompanhe consultas, cancelamentos e substituições. Pagamentos antigos ou sem data confiável exigem revisão.
- O histórico permite baixar o XML original, obter um resumo em PDF, exportar CSV e preparar uma resposta na Caixa de entrada. O cliente acessa as notas de produção pelo portal autorizado.
- Aplique a migração 0263 com o aplicativo. Faça backup do banco e preserve a chave de criptografia da instalação. Confira abrangência e roteiro em [Notas fiscais](docs/notas-fiscais.md).

## 6.11.9

- Na prospecção, uma pergunta como “Qual o valor?” após a apresentação de vários pacotes permite comparar os preços no WhatsApp e no Laboratório. O CRM confere o nome e o valor de cada pacote no catálogo atual.
- A pergunta automática antiga sobre o nome completo do serviço deixa de alimentar a IA nas conversas em andamento. Uma mudança de assunto não exige identificar um produto para continuar.
- Atualize o aplicativo. Não é necessário apagar o histórico, recriar agentes nem recadastrar os serviços.

## 6.11.8

- Agências e revendedores podem definir a identidade visual dos CRMs da sua carteira na Área de Clientes. Novas instalações podem herdar a marca padrão antes do primeiro cadastro.
- Quando a marca é gerenciada, a personalização fica bloqueada no CRM, inclusive para o proprietário. A moeda e as preferências pessoais continuam disponíveis. Ao liberar o controle, a identidade local anterior é restaurada.
- Contratações diretas mantêm a personalização no próprio CRM.

## 6.11.7

- Em **Configurações → Equipe e acesso**, escolha um dos seis perfis de acesso ou crie modelos personalizados para a empresa. Os usuários existentes conservam seus acessos individuais até a troca.
- Escolha o perfil ao convidar por link, enviar por e-mail ou cadastrar com senha. Para novos administradores, use o convite por e-mail. Ao trocar de perfil, revise as permissões, os departamentos, os grupos e as conexões.
- Antes de alterar um modelo compartilhado, confira as pessoas e os convites afetados. O histórico registra quem fez cada alteração.
- A transferência na Caixa de entrada considera integrantes ativos com permissão para operar o atendimento.

## 6.11.6

- O quadro do funil exibe a cor escolhida em uma faixa no topo e no fundo suave de cada etapa, inclusive nas que usam emoji. A opção **Cor padrão** restaura a aparência neutra.
- Em **Etapas**, use **Aplicar** para continuar editando ou **Salvar e concluir** para gravar a aparência e fechar. As outras abas conectadas recebem as alterações do funil.
- As cores já salvas voltam a aparecer sem recadastro ou migração de banco.

## 6.11.5

- A Agenda e o Meu Dia mostram os eventos do calendário do Google conectado à empresa. Os bloqueios de dia inteiro aparecem no topo, inclusive quando atravessam a virada do ano. Para ver só esses compromissos, selecione Google Agenda nos filtros.
- Os eventos externos são somente para consulta. Alterações e cancelamentos aparecem na próxima atualização da tela. Reagende reuniões criadas no CRM pelo próprio CRM para manter o vínculo com o Meet.
- Em Configurações → Atendimento → Horários, a administração pode ocultar os eventos ou liberar títulos explicitamente públicos. O padrão mostra horários e disponibilidade. Os agentes continuam consultando os bloqueios antes de reservar.
- A migração automática 0260 adiciona a preferência de visibilidade. A conexão Google já ativa é reaproveitada, sem importar cópias dos eventos.
- Esta entrega inclui as correções da 6.11.4 para a validação de preços no Laboratório e no atendimento, a identificação de pedidos de atendimento humano e o diagnóstico de pausas da IA. As conversas já pausadas permanecem nesse estado até a revisão da equipe.

## 6.11.4

- Os agentes conferem o preço e as condições na descrição integral de cada item consultado. Duração de reunião, horário e quantidade de canais passam por verificações próprias. Um item sob consulta não é oferecido como gratuito.
- Se o rascunho informar um valor incorreto, o CRM pode responder com o preço de tabela conferido quando a pergunta identifica um único item. Em caso de dúvida, pede esclarecimento. O Laboratório e as decisões recentes mostram o motivo da intervenção.
- A Caixa de entrada diferencia pedidos de atendimento humano das pausas por regra, impedimento operacional e limites do agente. As pausas anteriores à atualização são preservadas.
- Após a atualização, gere novamente as sugestões pendentes do Copiloto que usavam o catálogo anterior. Para retomar uma conversa pausada, confira o histórico e reative a IA quando apropriado.

## 6.11.3

- Em Financeiro, o menu Mais agora aparece acima dos indicadores. Todas as opções ficam acessíveis no computador e no celular, sem acionar os filtros dos cartões por engano.

## 6.11.2

- Ative E-mail marketing em Configurações → Módulos. Empresas com configurações, listas, campanhas ou outros registros de e-mail preservam o módulo na atualização. A migração 0259 separa as permissões de WhatsApp e e-mail.
- A equipe pode criar, editar, disparar e analisar campanhas conforme o perfil. Desativar o módulo pausa as campanhas e automações e mantém modelos, listas, histórico e descadastros. Ao reativar, revise o remetente e retome cada envio ou fluxo manualmente.
- Na Caixa de entrada, a aba Comercial separa o cartão Serviços e negócios das abas, destaca o número de negociações e alinha a seleção e a criação com o funil.

## 6.11.1

### Atendimento e pedidos

- A Caixa de entrada reúne anexos, produtos da loja, cardápio, compartilhamento de pedidos, cobrança, proposta e agendamento no botão + da resposta. Os atalhos seguem os módulos e acessos da equipe.
- Em Detalhes da conversa → Comercial, consulte compras e pedidos do contato. O pedido em andamento mais recente aparece junto ao nome e abre os detalhes para conferir o status ou preparar uma resposta.

### Outras novidades desde a 6.6.1

- **Financeiro e Asaas.** Abra os indicadores para ver as cobranças filtradas e acompanhe os recebimentos do cardápio. Em Assinaturas, [importe até 100 assinaturas por lote](https://github.com/osidney/wordpane-crm/blob/v6.11.1/docs/importacao-assinaturas-asaas.md) e confira os vínculos sugeridos antes de confirmar.
- **Agentes de IA.** O agente confere os preços no catálogo de Propostas e pede esclarecimentos quando há mais de uma opção. O Laboratório identifica as fontes consultadas e explica bloqueios.
- **[Cardápio e pedidos](https://github.com/osidney/wordpane-crm/blob/v6.11.1/docs/cardapio-delivery.md).** Prepare sacolas durante o atendimento e acompanhe pagamentos, cozinha e entregas. O portal inclui combos, QR por mesa, cupons e fidelidade.
- **[Lojas integradas](https://github.com/osidney/wordpane-crm/blob/v6.11.1/docs/loja-na-conversa.md).** Busque produtos com `/produto`, consulte o histórico de entrega e revise o resumo do pedido antes de compartilhá-lo.
- **[E-mail marketing](https://github.com/osidney/wordpane-crm/blob/v6.11.1/docs/email-marketing.md).** Crie campanhas com blocos e modelos, segmente contatos, compare versões A/B/C e acompanhe as vendas atribuídas.
- **Prospecção.** Escolha fontes, público e destino no extrator de leads. Confira o limite de gastos no resumo e consulte buscas anteriores pelo histórico.

### Atualização

Para atualizar da 6.6.1, faça backup do banco e aplique as migrações 0251 a 0258 em ordem antes de iniciar a nova versão. Revise as permissões de cada módulo. O envio de e-mail marketing começa desativado e a leitura de produtos requer autorização em cada loja.

[Consultar as notas de cada versão intermediária](https://github.com/osidney/wordpane-crm/blob/v6.11.1/CHANGELOG.md#6110)

## 6.11.0

- Financeiro reúne a visão geral, as cobranças, as assinaturas, as notas fiscais e os lembretes conforme as permissões da equipe. Os indicadores abrem a lista filtrada e separam recebimentos de pagamentos a compensar.
- A importação em lote fica em Assinaturas. Mais → Vínculos do Asaas permite conferir um vínculo individual antes de confirmar e retirar registros apenas do painel.
- As cobranças de pedidos com dados de pagamento do Asaas aparecem na origem Cardápio, com acesso ao pedido. O preparo e a entrega continuam em Cardápios e pedidos.
- Aplique a migração aditiva 0258 antes de iniciar a aplicação. Os dados de pagamento dos pedidos existentes são preenchidos conforme chegam atualizações do Asaas.

## 6.10.1

- Agentes de IA conferem cada preço pelo item do catálogo de Propostas. A conferência aceita nomes com números, comparações e convites para preparar uma proposta. Propostas individuais continuam restritas ao contato, às permissões e à validade.
- Em perguntas de continuidade, o agente pode identificar o item pelo histórico permitido e confirmar o valor atual. Em caso de ambiguidade, solicita esclarecimento sem executar ações do rascunho.
- O Laboratório separa documentos e fontes comerciais, mostra os itens conferidos e explica bloqueios sem expor respostas rejeitadas.
- Atualize a aplicação e teste em Agentes de IA → Laboratório → Canal de teste. Esta correção não requer migração adicional de banco. Mantenha o módulo Propostas e a permissão Consultar catálogo habilitados para informar os preços de tabela.

## 6.10.0

- Financeiro → Assinaturas permite consultar a conta Asaas conectada, conferir pagadores e trazer até 100 assinaturas por lote. O operador pode pesquisar por cliente, serviço, ID ou número de fatura.
- A revisão sugere contatos por vínculo de pagador ou documento único. Permite acompanhar sem contato e mantém separados os serviços do mesmo cliente. O relatório mostra inclusões, itens já vinculados e pendências.
- O extrato e os resultados reaproveitam os vínculos. A importação não cria cobranças nem altera os destinatários de mensagens. Assinaturas com erro de consulta são sinalizadas.
- Faça backup e aplique a migração aditiva `0257_asaas_subscription_import`. Confira as permissões da chave e os eventos conforme o [guia de importação](docs/importacao-assinaturas-asaas.md).

## 6.9.0

- Cardápio e Pedidos integra a Caixa de entrada com listas de produtos, links, sacolas preenchidas, repetição de compras e acompanhamento. A equipe revisa a resposta antes de enviar. No WhatsApp, agentes autorizados também preparam sacolas.
- O portal da loja ganhou identidade visual, favoritos, histórico local opcional, combos, pizza de dois sabores, QR por mesa, cupons, avaliações, fidelidade e cashback.
- O cliente confirma o pedido antes de gerar Pix ou abrir a fatura de cartão do Asaas. A confirmação do provedor libera o preparo. Cobranças inconclusivas passam por reconciliação. O iFood mantém seu fluxo próprio.
- A cozinha tem quadro de produção em tela cheia, impressão e entregadores. Resultados mostra conversão, recompra, descontos, avaliações e margem estimada. O faturamento do contato mostra os pedidos vinculados.
- Promoções permite preparar campanhas de aniversário, recompra e reativação. A recuperação de sacola é opcional e exige autorização de marketing.
- Atualização com backup do banco e migração aditiva `0256_food_delivery`. Revise as permissões e configure cada loja antes de habilitar IA, cobranças ou avisos. Consulte [o guia de operação](docs/cardapio-delivery.md).

## 6.8.1

- A ficha do pedido na Caixa de entrada separa dados, itens e entrega. Compras digitais exibem acesso e assinatura. A prévia permite incluir o resumo ou compartilhar apenas o rastreio antes de enviar.
- O histórico preserva as etapas informadas pela loja entre sincronizações, inclusive em entregas parciais. A Nuvemshop consulta as remessas disponíveis para acompanhar mudanças de rota. A entrega permanece pendente até ser confirmada pela origem.

## 6.8.0

- Loja na conversa reúne pedidos, rastreio, recompra, produtos e ofertas no atendimento. O atalho `/produto` abre a busca por nome ou SKU. É possível revisar o rascunho e vincular o envio confirmado a uma negociação.
- Catálogos de WooCommerce, Shopify, Mercado Livre, Nuvemshop e Hotmart têm ativação individual. O uso pela IA é opcional e requer permissão do agente. Os eventos da Hotmart continuam independentes da API de ofertas.
- Resultados apresenta links enviados, cliques e compras associadas. Meu Dia destaca pagamentos pendentes e oportunidades de recompra. A Central de etiquetas classifica compras por loja ou produto para segmentação.
- As migrações 0254 e 0255 são aditivas. Depois de atualizar, autorize a leitura de produtos em cada loja e ative o catálogo em Configurações → Módulos → Lojas integradas. Consulte [o guia](docs/loja-na-conversa.md).

## 6.7.0

- O novo módulo E-mail marketing reúne campanhas, editor de blocos, modelos reutilizáveis, envio de teste, agendamento e testes A/B/C de assunto ou conteúdo.
- Listas dinâmicas usam os contatos do CRM. A autorização para e-mail é independente dos outros canais. A fila confere o consentimento e os bloqueios antes do envio.
- As automações acompanham etiquetas e cliques e podem criar tarefas. Resultados reúne métricas de envio, engajamento e vendas atribuídas às campanhas.
- A atualização aplica as migrações 0251 a 0253. O envio começa desativado. Veja o [guia de configuração e operação](docs/email-marketing.md).

## 6.6.1

- O GitHub Actions publica imagens Linux AMD64 do CRM e do agente Elo no GHCR. Os perfis Dokploy usam as imagens prontas, sem compilar o código em cada servidor.
- A distribuição pela Área de Clientes recebe os identificadores imutáveis das duas imagens após as verificações da versão. O modo manual pode validar o Elo sem iniciar a distribuição.
- Para atualizar, confirme a permissão de leitura dos dois pacotes no servidor. A compilação local segue disponível para desenvolvimento. Esta versão não altera o banco do CRM.

## 6.6.0

- A Prospecção reúne visão geral, extrator de leads, empresas, listas, radar, abordagens, cadências e resultados. A extração começa no modo de coleta, com limites por fonte e orçamento mensal.
- A pesquisa reúne 18 fontes com filtros específicos e histórico por execução. Os ícones das redes e dos marketplaces identificam cada opção no seletor. Listas e etiquetas organizam os registros antes de importar. A exportação oferece Excel e CSV de acordo com a permissão do usuário.
- A prévia de conversão identifica duplicatas e conflitos. O operador pode salvar contatos ou abrir uma negociação independente por serviço, distribuir novos cartões entre vendedores e programar o próximo passo.
- O Radar identifica sinais por regra e permite revisão com IA. A abertura automática de negociações exige autorização, especialista, evidência, alta aderência e etapa válida. A coleta de dados não libera mensagens.
- Os relatórios distinguem custos em dólar, negociações, vendas e recebimentos. Cada negociação conta uma vez, e a análise da coorte de empresas inclui vendas de serviços adicionais.
- Antes de instalar, valide um backup e as migrações 0248 a 0250. Consulte [o roteiro de homologação](https://github.com/osidney/wordpane-crm/blob/v6.6.0/specs/230-prospecting/README.md).

## 6.0.0

- Um contato pode ter várias negociações, com funil, etapa, título, serviço, responsável, histórico, cobrança pontual ou mensal e próxima ação independentes. A ficha Serviços e negócios reúne os dados e separa valores em negociação dos já contratados.
- A seleção comercial na conversa orienta o cartão, a proposta e a cobrança. Propostas enviadas mantêm o vínculo escolhido. O aceite e o acompanhamento passam a usar a negociação correspondente.
- A ficha reúne projetos ligados por proposta, tarefas, contratos, agenda, histórico, cobranças, sugestões disponíveis e solicitações, conforme os módulos e permissões de cada equipe.
- É possível acompanhar a situação de um serviço ganho e compartilhar seu nome no portal. Pausar ou encerrar o acompanhamento não cancela assinaturas ou cobranças.
- Antes de atualizar, faça um backup recuperável. A migração 0247 mantém o cartão existente como principal e associa as propostas cujo contato já tinha uma negociação ao criá-las. Valide os vínculos antigos. Contratos e solicitações antigos permanecem sem vínculo. O compartilhamento começa desligado. Após criar cartões adicionais, restaurar uma versão anterior exige recuperar o banco correspondente.

## 5.7.2

- O Painel de negócios aparece para quem pode consultar pelo menos dois módulos ativos. Com um módulo, a visão geral leva à operação correspondente. Links diretos para o histórico de um contato continuam disponíveis para quem tem acesso.
- A programação de sete dias permite filtrar por módulo, texto, dia e itens que requerem atenção, com acesso à ficha de origem. A programação e a busca de contatos têm paginação. A busca aceita nomes sem acentos e números com máscara.
- Clínicas e Barbearias destacam os retornos até hoje sem novo agendamento. As agendas de atendimento e os pacotes de Estéticas preservam o contexto ao filtrar. Academias permite consultar aulas futuras e oculta alertas financeiros sem permissão, inclusive em Meu dia. Pet shops mostra retornos por pet e serviço com reagendamento. Agro relaciona os retornos de propostas à Agenda.
- Agências, Projetos e Advocacia preservam a consulta ao voltar da ficha. Os indicadores permitem filtrar as carteiras e a Central de prazos tem paginação.
- Cardápio e Pedidos separa os pedidos fora do prazo, mantém a busca e a origem ao trocar de situação e exibe o horário previsto e o histórico do cliente.
- Atualize o aplicativo com a nova imagem. Sem migrações de banco, ativação automática de módulos ou alterações nos grupos personalizados.

## 5.7.1

- A central de notificações fica em Meu dia, junto aos atalhos no computador e na barra superior em telas menores. O sino deixou de aparecer automaticamente nos cabeçalhos dos módulos, nas configurações e em Conversas adiadas.
- A troca de largura da tela reposiciona o mesmo controle sem fechar a central. Os avisos de pendências, os lembretes de tarefas e as opções de som das conversas continuam disponíveis.
- O ícone de volume identifica os controles de som na faixa de espera, nas conversas e nas preferências da caixa de entrada.

## 5.7.0

- A administração da Área de Clientes pode escolher, trocar ou desativar o CRM que atende os chamados da WordPane. O destino novo recebe acesso ao histórico dos chamados abertos e dos que aguardam o cliente. O anterior perde a autorização.
- Caixa de entrada → Suporte reúne filtros, histórico, resposta com confirmação e encerramento. O proprietário pode delegar o atendimento pela permissão Atender chamados da Área de Clientes.
- A migração `0246_platform_support` registra apenas o vínculo. A fila permanece desativada até a confirmação em Operação → Suporte na plataforma compatível. Consulte o [guia de configuração](specs/228-platform-support/quickstart.md).

## 5.6.0

- Em Caixa de entrada → Equipe, a aba Pessoas mostra o diretório da empresa, inclusive colegas sem histórico. A busca ignora acentos. O próprio perfil aparece com a identificação “Você”. O proprietário encontra um atalho para convidar pessoas.
- Novo grupo permite nomear uma conversa interna e escolher até 99 colegas. Os participantes podem consultar a lista, ver quem enviou cada mensagem e acompanhar as próprias não lidas. O botão Equipe soma mensagens de grupos e conversas individuais.
- A migração aditiva `0245_team_groups` cria grupos, participantes, mensagens criptografadas e confirmações de leitura individuais. O histórico privado anterior é preservado.

## 5.5.4

- Em Tarefas, o botão Criar lista fica no fim da barra de filtros, depois do seletor de seção. A ordem também vale para a navegação por teclado e no celular.

## 5.5.3

- Tarefas ganhou uma barra de filtros de largura completa. O planejamento, a responsabilidade, a lista e a seção mantêm a posição ao alternar a origem. A contagem em Organizar usa o espaço do ícone.
- No Kanban, o título acompanha o destaque do cartão sem cobrir o fundo com outra cor. As cores personalizadas e o foco de teclado são preservados.

## 5.5.2

- Configurações → Canais → WAME fica disponível por padrão para administradores autorizados. Também é possível acessar o painel pelo WhatsApp oficial e pelo Status dos canais.
- Cada empresa escolhe se cadastra uma instância. Os canais novos começam desligados e exigem confirmação. As seleções das instâncias existentes são preservadas.
- Sem migração de banco. Use o Compose atualizado ao recriar o aplicativo. A opção explícita `WAME_ENABLED=false` continua desativando a integração na instalação.

## 5.5.1

- Removidos o painel de números Salvy, o simulador e a API de contratação de linhas. A configuração do WhatsApp oficial, da WAME e da Uazapi permanece disponível conforme as permissões e os canais habilitados.
- A migração 0244 remove a tabela da integração somente se estiver vazia. Nenhuma linha ou assinatura externa é cancelada.

## 5.5.0

- Caixa de entrada → Equipe oferece conversa privada de texto entre dois membros, busca, rascunho por pessoa, histórico, não lidas e confirmação de leitura. As permissões da Caixa de entrada continuam valendo.
- Tarefas permite pesquisar e filtrar pela seção do Kanban. A barra de filtros reserva espaço para os campos e se adapta à largura disponível, inclusive com nomes longos.
- Central de ajuda → Suporte do CRM monta o pedido, permite revisar o contexto e abre o canal de suporte da marca ou a Área de clientes. O envio é confirmado no destino.
- Configurações → WhatsApp oficial → Números Salvy consulta DDDs, solicita linhas virtuais e confere o número registrado na Meta. A demonstração local funciona sem chave.
- A atualização inclui as migrações 0242 e 0243. Elas criam as estruturas de mensagens internas e da conexão Salvy. A remoção do vínculo de um membro exclui o histórico privado dele. Para preservar o histórico, revogue o acesso à Caixa em vez de excluir o membro.

## 5.4.0

- O painel Negócios reúne os módulos ativos, a programação de sete dias e os registros por cliente. A Caixa de entrada abre a mesma visão por contato. A Agenda filtra por módulo e leva à ficha de origem.
- Clínicas, Barbearias e Estéticas receberam filtros, melhorias no agendamento e na gestão de pacotes. Academias e Pet shops conectam matrículas, reservas e retornos a tarefas e negociações.
- Agências e Projetos organizam aprovações, entregas, pendências e responsáveis. Agro consulta as cotações vinculadas à propriedade. Advocacia permite filtrar a carteira por responsável, triagem e prazos vencidos.
- Cardápio e Pedidos permite filtrar a fila por situação e origem, com consulta do iFood limitada à loja selecionada.
- Para atualizar a partir da 5.3.1, substitua a imagem da aplicação. Não há migração de dados nem ativação automática de módulos.

## 5.3.1

- Redes sociais mantém os ícones quadrados no seletor e na lista de perfis, com mais espaço para os nomes. Facebook e Pinterest usam as mesmas marcas de Contas conectadas.
- O sino de notificações fica centralizado nos atalhos de Meu dia, com ou sem contador.
- Para atualizar a partir da 5.3.0, substitua a imagem do aplicativo. Não há migrações ou configurações novas.

## 5.3.0

- Nova tarefa permite recuperar um rascunho na mesma aba após atualizar a página. Os arquivos precisam ser anexados novamente. Ao cancelar ou salvar, o rascunho é descartado.
- Notificações agrupa lembretes do mesmo registro e permite adiar avisos por 15 minutos, uma hora, até as 9h do dia seguinte ou até a data e hora escolhidas. O adiamento vale para a pessoa e empresa neste navegador. O prazo de atendimento continua correndo. O resumo do dia usa contagens dos avisos ativos mediante solicitação e oferece uma versão local se a IA estiver indisponível.
- Campanhas oferece testes A/B com divisão equilibrada ou manual, objetivo por métrica e sugestões de texto ou próximo teste para revisão. Resultados atribui o valor de cada negociação ganha ao último envio elegível nos sete dias anteriores à primeira venda. Exige acesso ao funil e aos resultados. O valor representa vendas negociadas, independentemente da liquidação financeira.
- Cursos permite definir metas semanais, acompanhar retomadas e orientar o aluno sobre o próximo passo. A equipe controla canal, intervalo e limite de lembretes. Novos envios precisam ser ativados. O WhatsApp exige autorização individual e conversa elegível. As configurações anteriores de e-mail são preservadas.
- Formulários compara publicações e rascunhos. Resultados mostra a conversão por origem e por versão. Vendas vinculadas a várias respostas contam uma vez na primeira resposta elegível. Valores em moedas diferentes permanecem separados.
- Propostas guarda as revisões comerciais e avisa o autor sobre a primeira abertura do link, o retorno e o aceite. A abertura indica acesso ao link, sem identificar o leitor. O retorno interno entra na Agenda após o envio pelo CRM. Por padrão, aparece dois dias antes da validade, limitado ao dia do envio. É possível ajustar, desativar, concluir ou reabrir.
- Antes de atualizar, faça backup do banco. A inicialização aplica as migrações 0238 a 0241. O histórico começa com os documentos disponíveis e os novos eventos. Respostas e conclusões antigas não recebem origens, versões ou datas estimadas.

## 5.2.0

- Tarefas mantém a janela de criação, o texto e os arquivos já escolhidos quando o seletor de anexos é cancelado. Continua possível cadastrar uma tarefa sem anexo.
- Notificações mostra a quantidade de avisos, o tempo de espera e o prazo de atendimento. Permite buscar e separar atendimentos de lembretes, inclusive no celular.
- Campanhas reúne indicadores, busca, filtros por conexão e situação, ordenação e acesso direto às respostas e pendências. Duplicar abre o rascunho para revisão.
- Cursos e treinamentos mostra o progresso no catálogo e identifica quem está há pelo menos sete dias sem avançar, com acesso à revisão da matrícula.
- Formulários identifica alterações pendentes de publicação e permite localizar formulários por responsável ou funil, ordenar por conversão, copiar links e consultar respostas e negociações.
- Propostas destaca as que vencem até o terceiro dia seguinte, combina busca, filtros e ordenação e permite reutilizar itens e condições comerciais com novo destinatário e novas datas. Aceites e cobranças ficam na proposta original.
- A atualização da 5.1.6 preserva configurações e dispensa migrações de banco.

## 5.1.6

- Padroniza a identificação do WordPane CRM na interface, no plugin, nos exemplos de integração, nos testes e nos guias técnicos.
- O README passa a reunir telas do CRM, rotas de configuração e exemplos de uso de cada módulo. O índice de versões liga as notas de cada entrega à release correspondente.
- A imagem usa o usuário interno `wordpanecrm` e o comando `wordpanecrm-entrypoint.sh`. O comando antigo continua disponível para instalações existentes. A atualização da 5.1.5 dispensa migração de banco e preserva volumes, preferências e integrações.
- Para atualizar o plugin MCP, revise os [nomes das variáveis e a configuração](docs/api-v1.md).

## 5.1.5

- Em Tarefas → Organizar → Aparência dos cards, escolha Padrão, Faixa lateral ou Fundo suave para a Lista e o Kanban.
- O destaque pode seguir a prioridade, a primeira etiqueta ou a lista. Cada pessoa pode ajustar as cores das suas listas e restaurar a cor automática.
- A escolha fica salva por usuário e empresa. A atualização da 5.1.4 mantém o visual atual de quem ainda não escolheu um modelo e dispensa novas migrações.

## 5.1.4

- O proprietário pode gerar, substituir e revogar convites por link em Configurações → Equipe, mesmo sem servidor de e-mail. Cada link vale por 48 horas e dá direito a um único cadastro como membro. Quem recebe o convite pode editar o nome e o e-mail sugeridos e definir a própria senha.
- As tarefas agora mostram a prioridade uma única vez, em um indicador compacto comum à lista, ao Kanban e à matriz. Tarefas sem prioridade ficam sem o indicador.
- A atualização a partir da 5.1.3 requer a migração 0237_team_invites. Os convites por e-mail e o cadastro com senha temporária continuam disponíveis.

## 5.1.3

- Agora é possível remover um anexo pela ficha, pelo comentário ou pela prévia da tarefa. O CRM pede confirmação, preserva o histórico e atualiza a quantidade de arquivos.
- A lista e os cartões exibem o progresso das subtarefas em um contador compacto com a quantidade concluída e o total.
- A atualização da 5.1.2 não requer migrações adicionais.

## 5.1.2

- Um clipe mostra a quantidade de anexos na listagem de tarefas, incluindo os comentários. Abra a prévia para consultar imagens, PDFs e textos, alternar entre arquivos ou baixar o original.
- Ao criar ou editar uma tarefa, é possível reutilizar uma etiqueta de outra tarefa visível com o nome e a cor já definidos.
- A atualização da 5.1.1 dispensa novas migrações e mantém os arquivos e as etiquetas existentes.

## 5.1.1

- Tarefas aceita arquivos nos comentários, inclusive sem texto, e permite colar anexos na criação, edição e ficha da tarefa. A lista vem antes das etiquetas, que agora exibem a cor em todo o nome, seguida pelo responsável.
- A Caixa de entrada abre na primeira mensagem não lida. Em conversas já lidas, mostra o fim do histórico. Uma busca por mensagem continua levando ao resultado escolhido.
- Meu perfil reúne identificação, dados de acesso, tema pessoal e notificações. Os formulários de edição abrem sob demanda.
- Ao atualizar da 5.1.0, faça backup do banco e dos anexos e aplique a migração 0236 antes de iniciar a nova versão. Anexos anteriores permanecem vinculados às respectivas tarefas.

## 5.1.0

- Configurações → Canais → WAME reúne instâncias, diagnóstico e ativação independente de WhatsApp oficial, Instagram Direct, Messenger e Telegram. A central distingue a autorização solicitada da confirmação por mensagem recebida. O administrador pode revelar a URL privada, revisar mudanças e remover a conexão.
- Novas conversas de texto seguem os fluxos de atendimento da caixa de entrada, com acesso por conexão e respostas pelo canal de origem. O identificador da instância separa históricos e permissões. Anexos enviados, áudio, modelos, citações, grupos e a conexão por QR não fazem parte desta entrega da WAME.
- Ao atualizar da 5.0.2, faça backup e aplique as migrações 0234 e 0235 antes de habilitar a integração. O recurso é opcional. Para usá-lo, defina `WAME_ENABLED=true`, recrie o serviço, autorize os perfis no provedor e configure o webhook HTTPS conforme `specs/192-wame-multicanal/quickstart.md`. Nenhum canal é ativado na atualização.

## 5.0.2

- O funil agrupa os filtros adicionais com contador e mantém busca, atrasos e visualização à mão. Os rodapés dos cards alinham o responsável e a data, inclusive em negociações sem responsável. A origem evita repetir o nome do canal e as atividades antigas exibem uma data compacta.
- Em Configurações → WhatsApp, administradores podem testar uma chave própria da WAME para verificar telefone, bloqueio e webhook. Apenas diagnóstico, sem armazenar a chave, alterar canais ou trafegar mensagens.
- A atualização da 5.0.1 dispensa migrações. Atualize o serviço com a nova imagem. Para habilitar o diagnóstico opcional, configure `WAME_DIAGNOSTIC_ENABLED=true` no serviço e recrie o contêiner.

## 5.0.1

- O menu lateral exibe a busca logo após a marca, sem o cartão repetido de espaço de trabalho.
- Em Contatos, o filtro de etiquetas fica ao lado de segmento e etapa. A seleção permite pesquisar e combinar etiquetas, recuperar filtros salvos e acessar a central conforme a permissão. As ações em lote aparecem ao selecionar contatos.
- A atualização da 5.0.0 dispensa migrações. Após publicar a imagem 5.0.1, atualize o serviço e recarregue a página.

## 5.0.0

Reformulação visual da área autenticada do CRM. A atualização a partir da 4.7.0 dispensa novas migrações e preserva as configurações de marca e de acesso.

- Menu lateral, cabeçalhos, filtros, indicadores, tabelas e estados de foco seguem um padrão compartilhado entre os módulos. As notificações do cabeçalho usam os lembretes e atendimentos já disponíveis para o usuário.
- A Caixa de entrada alterna entre lista e fotos com identificação do canal. O número de mensagens aparece quando o canal informa a quantidade. O modo foco amplia a conversa sem descartar o rascunho. A busca no histórico inclui textos, legendas e nomes de anexos.
- Os detalhes de contatos e grupos reúnem atendimento, dados comerciais, integrações e ações rápidas conforme a conversa e as permissões.
- Meu dia, Tarefas e Agenda ganharam opções de acompanhamento e navegação. A Agenda inicia na semana. O funil permite alternar entre quadro e lista, consultar indicadores e iniciar o cadastro pela etapa aberta.
- Contatos ganhou um diretório com filtros e acesso ao atendimento. Resultados exibe a evolução das vendas e a distribuição por origem e responsável, respeitando o acesso aos dados.
- Para atualizar uma instalação, aguarde a publicação da imagem 5.0.0, siga o procedimento de backup do `INSTALL-IA.md` e valide a Caixa de entrada após recarregar o navegador. Os roteiros locais estão em `tests/e2e/experiencia-5.md`.

## 4.7.0

Entrega local cumulativa de Marketing, com quatro migrações (0230 a 0233). Faça backup antes da atualização. Consulte specs/189-paid-acquisition/quickstart.md.

- 4.1 · Jornada do cliente em Marketing, negociação e origem do contato, com registros do atendimento e do financeiro.
- 4.2 · Diagnóstico, links rastreáveis e eventos de conversão paginados sem o corte dos 250 leads.
- 4.3 · Rentabilidade por conta, canal e campanha, conjuntos e públicos quando identificados.
- 4.4 · Formulários de anúncios Meta e Google, TikTok via Make e páginas externas.
- 4.5 · Automações de entrada por campanha, conjunto e anúncio com etiqueta, etapa, responsável e tarefa.
- 4.6 · Especialista Enzo, análise de campanhas, comparação de responsáveis e simulação de verba.
- 4.7 · Revisão de alterações, histórico e pausa automática opcional por limite de gasto. Escrita externa permanece desativada por padrão.

## 4.0.0

- Agentes de IA com Atlas, radar de pendências em 16 áreas, nove modelos de equipe e planejamento local ou pelo provedor de gestão.
- Missões com simulação, revisão pelo proprietário, limites por ação, pausa e histórico. A autonomia começa desligada. Ações externas continuam nos módulos de origem.
- Memória compartilhada com teste antes da aprovação, decisões em Meu Dia e vendas associadas em Resultados.
- Aplicar as migrações 0228 e 0229 com a aplicação após backup. Guia em specs/188-ai-missions/quickstart.md.

## 3.25.0

- Central de etiquetas com painel, resultados, segmentos dinâmicos, fluxos e histórico. Etiquetas próprias para conversas, negociações, tarefas, projetos e empresas da prospecção.
- Critérios automáticos, revisão assistida e classificação opcional por IA, validade, restrições por equipe, grupos exclusivos e mesclagem protegida.
- Integração com Agenda, Meu Dia, campanhas, follow-ups e eventos comerciais. O guia das etapas 3.19 a 3.25 está em specs/187-labels/spec.md.
- Faça backup e atualize o aplicativo com as migrações 0224 a 0227 em conjunto, preservando os volumes. A classificação por IA permanece desativada até a configuração de cada etiqueta.

## 3.18.0

- Etiquetas de contatos, segmentos, regras de classificação e acompanhamento.
- Voz por provedor, prévia manual e preferência de áudio no WhatsApp.

## 3.17.0

- Central de IA com conexões criptografadas por empresa, modelos por função e agente, contingência opcional para texto, laboratório comparativo e orçamento com aviso. Inclui sugestão revisável de escopo em Propostas e geração de imagens com Gemini no Estúdio.
- Atualize o aplicativo preservando volumes e aplique a migração 0221. As chaves anteriores continuam válidas. Defina AI_CUSTOM_BASE_URLS apenas para endereços HTTPS personalizados autorizados.

## 3.16.1

- Botões de gravação e envio mais compactos e alinhados às ferramentas da conversa, com área de toque maior no celular. Atualize o aplicativo preservando os volumes, sem migrações adicionais.

## 3.16.0

- Redes sociais ganha seleção de perfil por usuário e empresa, consulta automática da comunidade, aprovações por etapa, fila editorial e desempenho consolidado por conexão. Configuração de publicação em Contas conectadas. Atualize o aplicativo preservando volumes. Não há migração adicional.

## 3.15.2

- Caixa de entrada com novos botões de gravação e envio, indicador de áudio e prévia responsiva. A medição do microfone para ao concluir a gravação. Atualize o aplicativo preservando volumes, sem migrações adicionais.

## 3.15.1

- Redes sociais ganhou gráficos comparativos, mapa de horários, classificação por leads e sugestões de IA por conta e período. Atualize o aplicativo preservando os volumes. Sem migrações adicionais.

## 3.15.0

- Entrada automática pela área de clientes para titulares elegíveis. Vínculos com e-mails diferentes ou revogados exigem autorização em Segurança, sem troca de códigos. Atualize os CRMs antes do painel.

## 3.14.1

- A caixa de entrada gera prévias WebP para imagens, renderiza uma janela do histórico extenso e atualiza em lote apenas as conversas alteradas pelos eventos de mensagem.
- Atualize o aplicativo preservando volumes. Sem novas migrações em relação à 3.14.0.

## 3.14.0

- Recuperação do acesso administrativo por instalação e entrada integrada opcional pela área de clientes. O proprietário autoriza ou revoga o vínculo em Configurações → Segurança.
- Atualize o CRM primeiro, mantendo os volumes. A migração 0220 adiciona o vínculo por empresa. Atualize então o painel. Configure o SMTP do CRM para a recuperação por e-mail.

## 3.13.2

- A caixa de entrada reutiliza consultas às fotos dos contatos e pausa a renovação de fotos fora da tela. O cabeçalho separa o responsável da situação do atendimento.
- Imagens na conversa e na prévia de envio podem ser ampliadas sem sair do CRM. A abertura em outra aba é opcional.
- Atualize o aplicativo preservando os volumes. Sem migração de banco.

## 3.13.1

- Integra o WhatsApp da área de clientes ao CRM escolhido. Valida a instância, protege o canal gerenciado e mantém a seleção de conversas e grupos.
- Atualize primeiro o CRM, preservando os volumes. A migração 0219 registra o vínculo e impede o reprocessamento de comandos. Atualize depois o painel e o worker. Para conexões anteriores, use Vincular ao CRM na área de clientes.

## 3.13.0

Entrega local consolidada das sete etapas de autonomia. Atualize somente a aplicação com o banco PostgreSQL 16 e os volumes preservados. O inicializador aplica as migrações 0217 e 0218. Não há ativação automática de missões ou canais.

- **3.7.0** · Central de autonomia com orientação por área, objetivo, equipe e acesso ao diagnóstico.
- **3.8.0** · Limites diários, horários, ações, especialistas e canais ou setores. Pausa central e revisão concorrente de configurações. Os orçamentos de IA permanecem no controle de custos existente.
- **3.9.0** · Métodos e cenários de laboratório para 14 especialidades.
- **3.10.0** · Missões recorrentes de prospecção vinculadas a um especialista e à versão da equipe. Verificação de evidências, consentimento, recusas, respostas e limites.
- **3.11.0** · Jornada comercial de qualificação, proposta e reunião. Controle antes dos efeitos automáticos de atendimento, retornos e fila editorial.
- **3.12.0** · Gestores acompanham pendências em dez áreas. Tarefas internas vinculadas à origem, com acompanhamento pelo Meu Dia e reversão quando disponível.
- **3.13.0** · Histórico por área, indicadores de 24 horas, revisão de configuração, simulação sem envio e proteção contra reservas concorrentes.

A central restringe os fluxos integrados. A opção Seguir o módulo conserva a operação anterior e seu histórico próprio. A pausa não cancela ações já iniciadas ou enviadas ao provedor. Uma ação por ferramenta e uma por resposta contam separadamente. As permissões de faturamento, publicação e atendimento continuam sob responsabilidade do módulo de origem.

## 3.6.4

- Meu dia com destaque na leitura das linhas e barra lateral recolhida com controles alinhados.
- Buscar módulo reúne a organização pessoal de menus, submenus, favoritos e separadores.
- Para atualizar, reconstrua a aplicação preservando o banco e os volumes. Sem nova migração.

## 3.6.3

- Agenda com programação lateral limitada ao calendário e linhas de compromissos responsivas por data.
- Agendamentos com horários mais legíveis, seleção destacada, navegação e painel de ações compactos.
- Para atualizar, reconstrua a aplicação preservando o banco e os volumes. Sem nova migração.

## 3.6.2

- Paginação compartilhada no CRM e no portal, com suporte a links, formulários e cursores.
- Sessões em grupos de quatro na equipe e em Instalar CRM, com destaque para o acesso atual.
- Configuração de horários responsiva e galeria dos 11 modelos de e-mail do CRM, portal e cursos.
- Para atualizar, reconstrua a aplicação preservando o banco e os volumes. Sem nova migração.

## 3.6.1

- Tarefas com grupos por prazo, fotos, cronômetro, progresso e compromissos do dia.
- Agenda mensal com seleção de data, filtros rápidos e programação lateral vinculada ao histórico do mês.
- Portal com alternativa de senha alinhada ao formulário de acesso.
- Para atualizar, reconstrua a aplicação preservando o banco e os volumes. Sem nova migração.

## 3.6.0

Entrega conjunta das etapas 3.2 a 3.6 no ambiente local.

- Em Aparência, o proprietário pode pré-visualizar e definir as cores da empresa, menu lateral, destaques de IA e balões de conversa.
- Marca permite configurar separadamente o login da equipe e o do portal do cliente.
- Navegação com busca, favoritos individuais e grupos recolhíveis. Equipe com filtros, indicadores, cadastro em janela e gerenciamento de sessões pelo proprietário.
- Convite do portal nos detalhes da conversa individual de WhatsApp, com verificação de cadastro, confirmação do perfil, registro da operação e aviso em rascunho. Requer módulo ativo, autorização e e-mail configurado.
- Atualização do serviço app mantendo os volumes. As novas preferências usam os registros existentes da organização. Conferir logins, temas e convites com dados de teste antes de publicar.

## 3.1.5

- Simplifica Marketing em cinco seções e mantém os atalhos para contas e desempenho social.
- Pausa a central de ligações e as novas configurações e pilotos de telefonia. Mantém os registros anteriores.
- Organiza a Central de ajuda por assunto com busca, tours e guias numerados.
- Permite criar, editar e remover assinaturas pessoais e da equipe com variáveis e prévia. Migração aditiva 0216_custom_reply_signatures.

## 3.1.4

- Restaura perfil e som no menu lateral e organiza o cabeçalho da conversa conforme o espaço disponível.
- Amplia os guias, busca, diagnóstico de problemas e ligação com Perguntar ao CRM.
- Assinaturas manuais com prévia, padrão da organização e preferência por atendente e conversa. A configuração antiga é respeitada enquanto não houver padrão explícito.
- Atualização local do app com migração aditiva 0215_reply_signatures. Preservar os volumes e confirmar a migração na inicialização.

## 3.1.3

- Padroniza as 12 seções de Redes sociais com título fixo, navegação e cabeçalho contextual nessa ordem. Remove orientações repetidas no Estúdio e preserva as da Caixa de entrada.
- Recompilar o serviço app. Sem migrações ou alteração de credenciais.

## 3.1.2

- Padroniza Configurações e o Guia de início. Identifica as automações do Instagram em Redes sociais no catálogo de módulos.
- O Estúdio distingue o modelo de imagem da arte atual do padrão da conexão e oferece acesso direto à configuração.
- Recompilar somente o app local. Sem migrações ou alteração de credenciais.

## 3.1.1

- Cabeçalho e navegação de Redes sociais alinhados em Automações e no Estúdio. Trocar de seção preserva a margem superior e evita recarregar a página inteira.
- Recompilar o serviço app local. Sem migrações ou alteração de credenciais.

## 3.1.0

- Redes sociais centraliza o Estúdio, o calendário, a biblioteca, a equipe editorial, aprovações e a navegação de automações. Marketing mantém o acesso à análise orgânica.
- Links anteriores do Marketing e da Agenda mantêm conexão e item de origem. Permissões e regras de publicação preservadas.
- Recompilar o serviço app. Sem migrações ou alteração de credenciais.

## 3.0.2

- Abas sem fundo no hover, seleção sublinhada e margens compartilhadas nas áreas de trabalho.
- Hierarquia da caixa de entrada, destaque exclusivo da pasta ativa no e-mail e cronômetro lateral nas tarefas.
- Atualização local por recompilação do serviço app. Sem migrações.

## 3.0.1

- Padrão visual de Prospecção aplicado aos módulos de atendimento, vendas, operação, marketing, formação, gestão e inteligência. Abas compactas, indicadores compartilhados e destaque violeta para orientação da IA.
- Corrige o contraste de botões em faixas escuras e mantém o fundo configurado nas conversas.
- Sem migrações adicionais em relação à versão 3.0.0.

## 3.0.0

- Interface com fonte Inter, superfícies neutras, navegação compacta e componentes compartilhados. Preferências personalizadas de fonte e tema continuam disponíveis.
- Prospecção com indicadores e empresas em grade ou lista. Estúdio de conteúdo com prévia de publicação e suporte a Story do Instagram com uma mídia.
- Atualize o aplicativo após o backup habitual. Esta versão não exige migração adicional em relação à 2.23.0.

## 2.23.0

- Portal do cliente com visão geral, busca, agenda, pendências, orçamentos, perfil, sessões e verificação em duas etapas opcional.
- Solicitações do portal na Caixa de entrada com atribuição, anexos, avisos, reabertura, sugestões de IA revisadas pela equipe e acompanhamento no Meu Dia e em Resultados.
- Academy com certificados personalizáveis, trilhas reorganizadas e ajustes no player.
- Faça backup e aplique as migrações 0210 a 0214. Consulte o [guia do portal](docs/portal-do-cliente.md).

## 2.22.0

- Distribuição acumulada da Academy. Loja com identidade própria, planos de serviços, pacotes de cursos, cupons, contratos e assinaturas.
- Marco 2.21.0 · Indicadores de aprendizagem, relatório CSV e sugestões com IA.
- Marco 2.20.0 · Tutor com transcrição, voz, referência a trechos e suporte. Criação assistida de aulas e questões.
- Marco 2.19.0 · Trilhas, pré-requisitos, avaliações, limite de tentativas e certificado com QR.
- Marco 2.18.0 · Acessos por pagamento, lembretes, avisos de aulas novas e tarefas de acompanhamento opcionais.
- Marco 2.17.0 · Área do aluno com controles de vídeo e avanço opcional. Matrículas, progresso e permissões foram antecipados na 2.16.0.
- Faça backup e aplique as migrações 0207 a 0209. Confira [Cursos e treinamentos](docs/cursos.md) antes de habilitar as automações.

## 2.16.0

- Confirmações do CRM seguem o tema da instalação e identificam a ação antes de excluir registros ou descartar alterações.
- A atualização aplica a migração 0206 automaticamente. A equipe decide quando ativar Cursos e treinamentos e liberar os acessos.

- Novo módulo opcional Cursos e treinamentos com editor, matrículas individuais ou por serviço e acompanhamento no CRM.
- O portal do cliente ganhou catálogo, aulas com vídeo em modo normal, teatro e tela cheia, anotações, materiais, tutor e certificados.
- A Agenda mostra os períodos de acesso da equipe. Meu Dia mostra vencimentos e Resultados reúne atividade e certificações.

## 2.15.0

- Marketing ganhou metas, análise de tráfego pago, mapa de calor de leads, funil de vendas, simulação de verba e prévia de relatórios. O detalhamento por dispositivo e região aceita CSV com validação dos cliques.
- Os relatórios agora permitem exportar campanhas em CSV e agendar o envio do link por e-mail ou WhatsApp.
- A fila editorial permite editar pautas, abrir rascunhos e excluir itens sem apagar publicações da biblioteca.

## 2.14.8

- Corrigida a sobreposição de miniaturas e legendas nas visualizações Grade e Lista ao selecionar publicações para automações de Instagram.

## 2.14.7

- Agenda com Programação, filtros por categoria, cliente, agente, canal, responsável, situação e execução, além de prioridades e análise opcional de indicadores.
- Publicações, pautas, atendimento, prospecção, contratos e prazos dos módulos integrados à Agenda e ao Meu Dia, sem reservar horários.
- Resultados de automações do Instagram por conta em Resultados.

## 2.13.4

- Comentários do Instagram com indicadores, galeria com contagens, filtros por origem e acesso ao Direct vinculado.
- Resultados com evolução diária, taxas por automação, atividade detalhada e sugestão de mensagem com IA sob demanda.
- Atualize o aplicativo sem migração de banco de dados.

## 2.13.3

- Automações de Instagram com busca por nome e gatilho, filtro de situação, resumo de 30 dias, cartões horizontais e acesso aos resultados de cada regra.
- Padronização de navegação, cabeçalhos, indicadores e cartões em áreas internas, incluindo Campanhas, Propostas, Contatos, Prospecção e Formulários.
- Gestão autônoma usa o horário do navegador para exibir a última análise e o histórico sem conflito com o fuso do servidor.
- Atualize a aplicação sem migração adicional. As regras e permissões existentes são preservadas.

## 2.13.2

- Automações do Instagram em quatro seções, com resumo, prévia da conversa, variações públicas, sugestão de Direct por IA e revisão antes da ativação.
- Atualize a aplicação sem migração adicional. As regras existentes mantêm os gatilhos e a configuração de envio.

## 2.13.1

- Instagram · alinhamento dos campos e das mensagens de teste, quebra de links longos e correção das opções de participante. Sem migração adicional.

## 2.13.0 — 2026-12-21

- Automações do Instagram com seleção de até 500 publicações, regras para publicações futuras, filtros de mídia e reutilização da regra ao agendar conteúdo no Marketing.
- Respostas públicas com variações e emojis, gatilhos, botões no Direct e sequências com espera, envio de materiais, movimentação de etapas e transferência para a equipe.
- Biblioteca de divulgação e métricas de links, respostas e vendas atribuídas. Os anexos nativos dependem do suporte do canal. Consulte o [guia de automações](docs/instagram-post-automation.md).
- Na atualização da 2.8.3, preserve o banco e a mídia, faça backup e aplique as migrações 0202 a 0204 antes da inicialização. Verifique a URL pública HTTPS para entrega dos arquivos e os webhooks da conta antes de ativar novas regras.

## 2.8.1

- Grupos em Todas e Não lidas, busca unificada e filtro dedicado.
- Respostas manuais a comentários na caixa, fotos disponíveis e histórico com identificação das automações confirmadas.

- Caixa de entrada com comentários persistidos por conta, recepção por webhook, paginação e reconsulta de divergências.
- Recuperação de comentários já recebidos pelas automações do Instagram, avisos de novas interações e rascunhos com IA sob demanda.

## 2.8.0

- Estúdio Criativo com seleção de modelos por conexão, oito estilos, cinco formatos e referência visual da biblioteca da empresa.
- Variações e montagem de carrosséis para revisão no editor de publicações.

## 2.7.0

- Estúdio de redes sociais com calendário, publicação multicanal, variações por conta, biblioteca, artes com IA e planejamento em lote.
- Revisão no portal do cliente, fila editorial supervisionada ou automática com autorização do proprietário e atribuição de vendas por links rastreáveis.
- Espaçamento do resumo de Marketing no Meu Dia.

## 2.0.3

- O Perfil da Empresa no Google é validado pelas avaliações no Zernio e aparece com acesso à reputação, separado das mensagens diretas e de Google Ads.

## 2.0.2

- Configurações do Zernio identifica contas de anúncios separadamente das caixas de mensagens. Google Ads usa o ícone oficial em Marketing e no painel de conexões.

## 2.0.1

- Meu Dia destaca a prioridade do período e reúne agenda, atalhos e pendências por escopo. Acesso rápido à Inteligência para proprietários.

## 2.0.0

- Inteligência reúne prioridades, oportunidades, memória de clientes, metas por agente, gestão autônoma e análise de receita para o proprietário.
- Perguntar ao CRM oferece consulta por texto e voz e atalhos para revisar ações. A transcrição depende da configuração do provedor.
- A migração 0196 registra metas por agente. Os novos gestores começam desativados. Veja [o roteiro de verificação](docs/inteligencia.md).

## 1.70.0

- Marketing reúne Redes sociais, Reputação, Comentários, Menções, Ligações e Conversões. A Caixa de entrada oferece atalhos e o Meu Dia pode mostrar avaliações pendentes.
- Migrações 0192 a 0194 para publicações, preferências de acompanhamento e comprovantes de conversão. Ações externas têm controles independentes e ficam desligadas por padrão.
- [Configuração e validação](docs/marketing-170.md).

## 1.63.0

- Marketing com nove redes via Zernio, tráfego do site (GA4), SEO (Search Console), biblioteca de criativos, retorno e auditoria de conversões. A migração 0191 preserva as contas diretas.
- Consultores de marketing no painel. Alterações de campanhas por confirmação do proprietário ficam desativadas por padrão. Consulte o [guia de Marketing](docs/marketing.md).

## 1.62.0

- Módulo opcional Inteligência de Marketing com conexões de leitura Google Ads e Meta Ads, campanhas e criativos, indicadores comerciais, qualidade de leads, análise assistida, Meu Dia e ficha de contato.
- PDF por período, arquivo mensal por moeda e links temporários revogáveis. A migração 0190 é aditiva. Configure os aplicativos OAuth conforme [o guia do módulo](docs/marketing.md) antes de conectar contas.
- Mais identificadores de rastreamento preservados na captura de formulários.

## 1.61.0

- Gestão em Agentes de IA, com 15 áreas, simulação, fila de recomendações, políticas, histórico e orientação no Meu dia. Diagnóstico manual disponível com a gestão pausada.
- Ciclos programados e por evento, limites por área, aprovações e execução interna opcional. Sínteses com IA dependem de agente publicado e orçamento.
- Migração aditiva 0189. A atualização não habilita gestores nem libera mensagens, cobranças ou alterações de contratos. Consulte [o guia de gestão](docs/gestao.md).

## 1.49.1

- Alinhamento dos controles de planejamento, recorrência, compartilhamento e etiquetas na criação e edição de tarefas. Sem migração adicional.

## 1.49.0

- Portal do cliente com leitura do contrato, prévia da assinatura por nome completo e comprovante no PDF. O gestor do CRM pode copiar o link de assinatura de contratos pendentes.
- Agenda compartilhada, cadastro e faturamento por link do WhatsApp seguem o visual do portal em desktop e celular.
- A atualização da 1.48.0 preserva os aceites existentes, sem migração extra. Reabra a página para concluir assinaturas iniciadas na versão anterior. [Fluxo e validação](specs/176-portal-signature/spec.md).

## 1.48.0

- Tarefas em lista, Kanban, linha do tempo, calendário e matriz, com preferências por integrante e lista, pastas, filtros salvos e edição em lote.
- Prioridades, etiquetas, dependências, recorrência por dias da semana, lembretes, estimativas, cronômetro, Pomodoro e relatório de carga.
- Planejamento por texto, sugestões de IA, áudio, modelos de projeto, automações opcionais do CRM e progresso compartilhável no portal.
- Atualização a partir da 1.38.0 requer backup e migrações 0186 a 0188 antes de atender requisições. As automações exigem ativação explícita. Consulte [Tarefas](docs/tarefas.md).

## 1.38.0

- A área do cliente reúne catálogo, serviços, contratos, solicitações, cobranças e notas fiscais. O gestor pode revisar preço, vigência e permanência antes de aceitar. O histórico preserva a versão aceita.
- Serviços e contratos permite configurar planos, modelos, vínculos, aprovações e renovação com novo aceite. O CRM pode preparar tarefas, registrar o lead, gerar cobranças e acompanhar pagamentos.
- Notas fiscais de serviço permite preparar NFS-e pelo Asaas ou Notaas. A emissão automática exige configuração específica.
- Atualização requer backup e migrações até 0185. Habilite os módulos em Configurações após a atualização. Revise os [procedimentos comerciais](docs/servicos-e-contratos.md) e [fiscais](docs/notas-fiscais.md) antes de autorizar automações financeiras.

## 1.29.4

- A caixa de entrada abre os dados enviados na ficha do contato, separa a autorização de campanhas e identifica a tarefa vinculada à negociação.
- As filas e os cartões ficam mais compactos no desktop. A área de clientes organiza busca, vínculo e solicitação de dados.

## 1.29.3

- O adaptador de IA omite a temperatura no gpt-6-luna da OpenAI e respeita recusas explícitas desse parâmetro nas tentativas do mesmo modelo.
- Uma falha de geração no atendimento automático registra o diagnóstico e mantém a IA disponível para a próxima mensagem. Pedidos de atendimento humano continuam com prioridade.

## 1.29.2

- Revisão responsiva da Prospecção, indicadores, cadências, histórico, recusas e chamadas. Os indicadores passam a acompanhar o espaço disponível no painel.
- Sem novas migrações além das previstas na 1.29.1.

## 1.29.1

- Prospecção interrompe cadências por resposta ou recusa do destino mesmo sem vínculo. Uma liberação administrativa exige evidência e preserva o histórico.
- Histórico por tentativa, tarifa estimada, teto por plano, custo final informado pela administração e revisão do atendimento. Correção do impasse entre duas confirmações de e-mail concorrentes.
- Resultados por vendedor, especialista informado e canal, com objeções, descadastros ativos e atribuição de vendas em 30 dias.
- O piloto de voz confere instruções publicadas. Transferências com falha ou sem confirmação podem gerar tarefa interna sem rediscagem.
- Aplique as migrações 0176 a 0178 antes de iniciar a versão. Confira o [roteiro comercial](specs/173-commercial-operations/spec.md) e o [piloto de voz](tests/e2e/voice-specialist.md). Instalações sem tarifas e sem teto mantêm o fluxo assistido.

## 1.29.0

- Entrega local conjunta das frentes 1.26 a 1.29. Prospecção recebe fila diária, interrupções, revisão assistida de contatos e indicadores por responsável.
- O piloto de voz verifica especialista, número e destino de transferência. A configuração antiga de três campos fica desabilitada. Não há ativação automática.
- Migrações 0173 a 0175. Consulte [validação e reversão](specs/173-commercial-operations/spec.md) antes de qualquer atualização externa.

## 1.25.0

- Prospecção oferece coleta opcional por sites antes da qualificação por especialista, com orçamento e revisão.
- Cada empresa pode ter um plano comercial com responsável, até 12 etapas e indicação das permissões. Salvar não envia mensagens.
- A ligação vinculada à conversa permite preparar uma tarefa com resumo editável. A discagem piloto pelo ElevenLabs com Twilio é opcional e fica desativada por padrão.
- Migrações 0171 e 0172. Consulte o [roteiro de validação](specs/172-commercial-pilot/spec.md) antes de homologar.

## 1.24.0

- Coordenação opcional por intenção com contexto da conversa, transcrições, limite de confiança e revisão no Laboratório.
- Equipe Desenvolvimento comercial com nove perfis e 36 cenários. A prospecção permite selecionar o especialista da busca ou qualificar até 25 empresas para revisão humana.
- Conector de pós-chamada do ElevenLabs com assinatura, transcrição por participante e análise disponível na conversa vinculada. Migrações 0169 e 0170.
- [Roteiro de revisão e limites](specs/171-agent-coordination/spec.md).

## 1.23.0

- Agentes de IA ganha permissões independentes de consulta e operação assistida nos nove módulos. A equipe revisa e confirma uma operação pelo cartão da sugestão pendente na conversa.
- As prioridades comerciais permitem programar um retorno pelo especialista da rota, com autorização individual, verificação de consentimento e interrupção por mudança de contexto. Recuperação exibe indicadores dos últimos 30 dias por etapa.
- Em Conhecimento, conecte uma API JSON, ERP, n8n, WooCommerce, Google Sheets ou Drive. Revise uma prévia e escolha o escopo e a frequência. Os agentes consultam somente a última versão aprovada. Webhooks permitem alterar as assinaturas e enviar um teste assinado.
- O aprendizado supervisionado compara respostas antes e depois, testa exemplos anteriores e impede aprovar regressões. Aprovação e reversão alteram o rascunho da equipe.
- Para atualizar, faça backup, mantenha a chave de criptografia e aplique a migração 0168 antes do atendimento. Nenhum módulo ou envio é ativado na atualização. O painel de webhooks exige API_V1=on. Na reversão, preserve a tabela de testes, pause consultas agendadas de conectores e evite editar fontes, equipes e retomadas na versão anterior.

## 1.22.0

- O funil destaca avanços confirmados por agentes, com origem, destino, horário e histórico recente. A IA recebe as próximas etapas e os requisitos do funil. Ganho e perda continuam sob controle humano.
- Voz por agente no WhatsApp com prévia e limites da conta ElevenLabs. A equipe aguarda a transcrição de áudio e encaminha para atendimento humano quando não consegue interpretar o áudio.
- Diagnóstico, metas e indicadores de participação dos agentes. As transferências podem incluir um resumo estruturado. As sugestões permitem abrir registros autorizados de módulos de negócio, revisar retornos e editar correções antes da aprovação.
- As integrações podem assinar eventos de resposta do agente e de mudança de etapa. Nenhuma inscrição é adicionada automaticamente.
- Antes de atualizar, faça backup e aplique as migrações 0166 e 0167 na ordem habitual. Confira o diagnóstico e valide as regras em Copiloto antes de liberar automações. A atualização preserva os modos de operação. Se voltar à imagem anterior, suspenda novas assinaturas desses dois eventos e evite salvar equipes com o editor antigo.

## 1.21.0

Consolidação local do roteiro 1.15–1.21.

- A caixa de entrada distingue responsável, autor das mensagens e atividade da IA. A identificação abre o histórico de respostas e transferências registradas.
- A biblioteca passa a 100 agentes e 30 equipes. Inclui busca por segmento, filtros, favoritos, paginação, retratos e cenários de teste.
- Minhas equipes permite criar, duplicar e combinar perfis, configurar regras e transferências e salvar modelos privados. A central publica as equipes em conjunto.
- Permissões individuais para consulta de registros do contato em nove módulos de negócio. A leitura é opcional e não altera os registros. Clínicas, Estéticas e Advocacia exigem Copiloto.
- Criador por descrição, coordenação com Atlas, simulação de rotas e indicadores dos integrantes. A geração por IA pode consumir créditos.
- Atualize a imagem sem migração de banco. Mantenha a central como está até revisar o rascunho e as prioridades. Ao voltar a uma imagem antiga, evite republicar a equipe até restaurar uma versão compatível com grupos.

## 1.14.1

- Meus agentes ganhou ações de pausa, ativação, duplicação e remoção no próprio card. A cópia fica pausada, sem regras, transferências ou autorizações automáticas.
- Ao remover, confira regras, transferências e cenários críticos e escolha se outro agente disponível deve assumir os vínculos. A alteração permanece no rascunho até a publicação da equipe.
- Atualize a imagem sem migração. Modelos, versões anteriores, histórico de atendimentos e custos permanecem disponíveis.

## 1.14.0

- A biblioteca em Agentes de IA reúne 20 perfis com retratos editáveis, exemplos de conversa, regras e permissões. Seis equipes trazem transferências prontas para revisar.
- Personalize a empresa, conexão, funil, etapa e atendimento humano antes de adicionar ao rascunho. O canal inicial é Somente laboratório. O modo de atendimento das conexões existentes permanece igual.
- O Laboratório oferece 83 cenários por especialidade. Testes com IA podem consumir créditos e não certificam a publicação nem executam ações reais.
- Atualize a imagem sem migração. Modelos são opcionais e não alteram a equipe publicada. Para usá-los em atendimento, revise as regras, o canal e as permissões e publique a equipe.

## 1.13.11

- A central de agentes permite oferecer horários, link individual ou ambos. O agente pode exigir antecedência maior, limitar o período e aceitar escolhas como “o segundo horário”. Cancelamento e reagendamento exigem permissão e confirmação.
- A Agenda consulta conflitos no Google Calendar conectado antes de oferecer e reservar horários. Se a consulta falhar, não confirma a reserva.
- Atualize a imagem sem migração. Revise as permissões e os limites antes de publicar a equipe. Os canais mantêm o modo atual.

## 1.13.10

- Arraste um PDF para a conversa, confira o anexo e acrescente uma legenda antes de enviar.
- O CRM rastreia anexos enviados pela Uazapi e reconcilia recibos atrasados, inclusive quando a resposta inicial se perde. A espera por anexos passa de 25 para 90 segundos. Sem confirmação, o CRM consulta o envio original sem repetir a mensagem.
- Atualize a imagem mantendo as configurações. Sem novas migrações em relação à 1.13.9. Para quem atualiza da 1.13.4, a inicialização aplica a migração 0165_lead_actions.

## 1.13.9

- O menu, o funil e o painel da negociação compartilham uma conexão de atualizações por aba. Isso libera conexões do navegador para carregar o quadro e a Agenda ao usar duas abas.
- Sem novas migrações em relação à 1.13.8.

## 1.13.8

- O botão Fechar e a tecla Escape permitem sair de Agendar mensagem e Criar reunião durante o carregamento da Agenda. A consulta é cancelada ao fechar.
- Sem novas migrações em relação à 1.13.7.

## 1.13.7

- O card de negociação permite agendar mensagens, acompanhar envios pendentes e criar reuniões do Google Meet pela conversa do cliente.
- Cada negociação aceita várias próximas ações, com prazos, responsáveis e lembretes individuais. O quadro destaca a mais próxima e a Agenda mostra todas.
- A atualização requer a migração 0165_lead_actions. A ação existente continua disponível.

## 1.13.6

- O funil de vendas ganhou cards mais compactos, com ajustes nos títulos de etapa, nomes, canais, valores, próximas ações e prazos.
- Na Agenda, os horários continuam em destaque e os títulos dos compromissos ficaram mais leves na grade e menores na lista.
- Atualize a imagem mantendo as configurações. Sem novas migrações em relação à 1.13.5.

## 1.13.5

- Os cards do funil exibem a foto de perfil de quem responde pela próxima ação ou, na ausência dessa pessoa, pela conversa. Se a foto não carregar, o card exibe as iniciais.
- Faça backup e atualize a imagem mantendo as configurações. Sem migração adicional em relação à 1.13.4.

## 1.13.4

- A equipe nativa recebe mensagens e recupera a fila após reinício mesmo sem agente externo. Confira os canais automáticos habilitados antes da atualização.
- Pedidos de atendimento humano identificados pelo roteador pausam o Copiloto. A equipe pode retomar a IA pelas opções da conversa.
- O roteamento filtra intenções pela disponibilidade, registra a origem e o destino e preserva a preferência por perfis elegíveis após publicação. Autorizações e resumos anteriores à revisão ficam de fora.
- Uma volta ao agente anterior é permitida. A segunda alternância consecutiva em 30 minutos encaminha à equipe.
- O laboratório diferencia envio, aprovação de ação, descarte e chegada de nova mensagem durante a revisão.
- Faça backup e atualize a imagem mantendo as configurações. Sem migração adicional em relação à 1.13.3.

## 1.13.3

- Os cards do Funil de vendas destacam conta e canal, valor, prioridade, próxima ação, prazo, responsável e sugestões da IA. A última mensagem da conversa é diferenciada da atividade da negociação.
- O menu agora usa “Funis de vendas” e “Agentes de IA”. Os links existentes continuam funcionando.
- O Financeiro separa cobranças canceladas e estornadas nos selos e filtros conforme o status recebido do Asaas.
- Faça backup e atualize a imagem mantendo as configurações de cada instalação. Sem novas migrações em relação à 1.13.2.

## 1.13.2

- Agenda com horários e títulos em destaque, contadores em telas estreitas, indicação de hoje e da seleção e atalho para a lista de compromissos.
- Contatos ocupa a altura disponível e identifica as etapas pelo funil. Propostas e Campanhas confirmam o descarte ao voltar à lista.
- Agentes e Laboratório distinguem simulação, aprovação e avaliação automática. Histórico, custos pendentes e falhas de geração têm informações mais precisas. O Laboratório continua em Agente.
- Revisão de formulários, diagnóstico de prospecção, mídia do Instagram, indicadores, configurações e janelas da caixa de entrada e tarefas.
- Atualize a imagem e mantenha as configurações de cada instalação. Faça backup antes de atualizar e execute as migrações pendentes até 0164 pelo inicializador padrão. Sem nova migração em relação à 1.13.1.

## 1.13.1

- O agente confere preço e prazo para o mesmo produto e revalida as fontes antes das ações e confirmações.
- Agendamentos e cobranças verificam a proposta enviada e a validade da confirmação.
- Resultados e Custos usam a mesma atribuição de ganhos e o mesmo extrato para o período escolhido. O proprietário pode conciliar reservas interrompidas após uma hora.
- Aplique a migração 0164 antes de iniciar o aplicativo. Para envios antigos, a última atualização é uma aproximação do horário de envio.

## 1.13.0

- Nova aba Custos com orçamento por empresa, canal e agente, alertas por faixa e projeção mensal.
- Reserva antes das chamadas, extrato por execução, conciliação manual de valores pendentes e exportação CSV.
- Retorno estimado sobre negociações ganhas com atribuição única. [Guia e limites](specs/161-agent-finance/spec.md).

## 1.12.0

- Bases por organização, departamento e agente, com revisão das atualizações de páginas públicas.
- Importação de PDFs digitalizados em português, busca por conceitos e consulta aos trechos usados na resposta.
- Conferência de valores e prazos com o catálogo e as propostas vigentes. [Guia de uso e limites](specs/160-knowledge/spec.md).

## 1.11.0

- Inteligência comercial com classificação revisável, objeções e histórico de fechamento por etapa.
- Recuperação por etapa e reativação de clientes com prévia, consentimento e intervalo entre campanhas.
- Propostas com múltiplos produtos, aprovação de descontos e recomendações complementares.
- Migrações 0158 a 0160, incluindo reparo das sequências de follow-up. [Guia](specs/159-commercial/spec.md).

## 1.10.0

- Supervisor de IA com auditoria por agente e canal, limites diários estimados e histórico de pareceres.
- Alertas de risco alto, pausa opcional e resolução registrada. Revisão das recomendações no Laboratório.
- Relatórios diários e semanais no fuso da empresa. Migrações 0156 e 0157. [Guia do Supervisor](specs/158-agent-supervisor/spec.md).

## 1.9.0

- Laboratório com cinco guias, jornadas de múltiplos agentes e histórico cifrado de comparações A/B.
- A publicação com canais automáticos exige aprovação dos cenários críticos de roteamento no rascunho atual, válida por 24 horas.
- Correções e dúvidas entram na fila de aprendizado. O proprietário revisa as sugestões e publica separadamente.
- Migrações 0154 e 0155. [Escopo e validação](specs/157-agent-lab/spec.md).

## 1.8.2

- Respostas fixas e ações diretas configuráveis nos destinos do fluxo.
- Anexos PDF com aprovação humana no WhatsApp.
- Duração e falhas por bloco, reavaliação sem efeitos e devolução segura para revisão.
- Correção da gravação de versões e decisões depois da leitura da ficha do contato.
- [Guia de configuração e piloto isolado](specs/156-agent-actions/spec.md).

## 1.8.1

- Ramificações em Canais e regras com condições encadeadas, validação e teste local.
- Permissões de ferramentas por destino e caminho percorrido no Laboratório e no histórico.
- Retornos persistentes para revisão da equipe. O vencimento não dispara mensagem. Requer a migração 0153.
- [Guia de configuração e operação](specs/155-agent-branches/spec.md).

## 1.8.0

- Fluxo de atendimento com ordem ajustável por arraste, teclado ou botões. Regras por prioridade comercial e encaminhamento direto para pessoas.
- Laboratório com comparação de dois perfis, critérios de regressão e prévia da busca nos documentos do agente.
- Resultados com revisão em lote, prioridades comerciais e custos por agente em CSV.
- Consulte [o guia de configuração e limites](specs/154-agent-flows/spec.md).

## 1.7.0

- Memória por contato revisada pela equipe, respostas em partes e modelo alternativo configurável.
- Planos de até cinco ações com aprovação conjunta e registro do progresso.
- Jornadas de teste com importação e exportação, supervisão de atendimentos e orçamento estimado por agente.
- Consulte [operação e limites](specs/153-agent-operations/spec.md). A atualização requer a migração 0152.

## 1.6.0

- Perfis com disponibilidade, limites, voz, fontes de conhecimento e permissões por ferramenta. Transferência para atendentes selecionados.
- Ações de CRM, propostas em rascunho, agendamento e cobrança de oferta autorizada mediante confirmação. As novas automações começam desativadas.
- Laboratório com conversa contínua, testes em lote e nota mínima por perfil. Resultados com consumo, tempo de resposta e satisfação.
- A imagem inclui ferramentas de extração de PDF e DOCX. Consulte [as políticas de operação](specs/152-agent-policies/spec.md).

## 1.5.0

- Central de agentes com regras por conexão, funil, etapa, horário e intenção. Transferências entre perfis e atendimento humano.
- Revisão de sugestões na conversa, simulação e comparação de versões no Laboratório. Histórico e indicadores por agente.
- A migração 0151 é aplicada na inicialização. A central começa desativada. Configure o provedor, publique as regras e confira o interruptor geral antes de atender.

## 1.4.1

- Organize o menu pessoal arrastando itens e separadores com o mouse, pelo toque ou pelo teclado.

## 1.4.0

- Central de configurações com busca, visão geral, ações pendentes, contas e filtros de módulos.
- Editor de login com prévia, ícones, imagens e cores. Preferências pessoais de avisos e histórico de alterações.
- Dados de empresa, campos de cadastro, origens complementares, departamentos, sessões e consumo estimado de IA.
- Aplique a migração 0150 antes de executar a nova versão. Os contêineres fazem isso na inicialização.

## 1.3.12

- Os avisos de leads, vínculos, menções, tarefas, ofertas e follow-ups ficam em cascata. Use o contador para expandir a lista e abrir ou dispensar cada aviso.
- As entradas no funil mostram o contato, o funil e a cor da etapa. Inclui as mudanças de Configurações da versão 1.3.11.
- Atualize a imagem mantendo o banco e os volumes existentes. Nenhuma migração adicional.

## 1.3.11

- Atualizamos a navegação das Configurações, o painel de canais e as telas de WhatsApp oficial, Instagram, Messenger, TikTok, Zernio e IA.
- As redes sociais conectadas ganham atalhos no menu. Use o Zernio para localizar e conectar outras contas.
- O proprietário pode reutilizar as chaves de contas conectadas ao Zernio na mesma organização. A tela identifica cada chave pelos quatro últimos caracteres.
- Mantivemos o ícone de contorno do Instagram no menu lateral.
- Atualize a imagem mantendo o banco, as chaves de criptografia e os volumes existentes. Nenhuma migração adicional.

## 1.3.10

- O ícone do Instagram no menu lateral acompanha o traço, o tamanho e a cor dos demais atalhos, tanto no menu aberto quanto no recolhido.
- Atualize a imagem mantendo o banco e os volumes existentes. Nenhuma migração adicional.

## 1.3.9

- A tela Conexões do WhatsApp reúne busca, configuração por conta, catálogo, cadastro e atualização de credenciais.
- Gerencie as conversas liberadas em uma janela com busca por nome ou telefone e dez contatos por página. As ações da conta ficam alinhadas à direita.
- Ao salvar a sincronização seletiva ou de contatos cadastrados, é possível confirmar a desativação dos grupos na mesma operação. O histórico é preservado.
- Atualize a imagem mantendo o banco e os volumes existentes. Nenhuma migração adicional.

## 1.3.8

- Cada conta Uazapi pode receber todas as conversas, apenas as de contatos cadastrados ou apenas as liberadas por comando pelo WhatsApp. O proprietário pode escolher etapa, responsável e IA e pausar a sincronização pelo painel.
- Aplique a migração 0149 pelo inicializador normal da imagem, preservando banco e volumes. Contas existentes permanecem em modo completo. Antes de vincular um número pessoal, escolha o modo seletivo. O destinatário vê os comandos enviados.
- O filtro atua na entrada de novas mensagens e não apaga o histórico. A mudança de modo remove as liberações anteriores.

## 1.3.7

- O Financeiro agora alinha cliente, valor, vencimento, origem, situação e ações em uma linha por cobrança nas telas largas. Em telas menores, os dados se reorganizam para facilitar a leitura.
- Atualize a imagem preservando o banco e os volumes atuais. Não há novas migrações.

## 1.3.6

- Quando houver mais de um cadastro ativo no Asaas para o mesmo CPF ou CNPJ, escolha o pagador ao emitir a cobrança ou criar a assinatura. O CRM reutiliza a escolha nas próximas cobranças da mesma organização e ambiente.
- Para uma cobrança em preparação, use Retomar emissão e envio no histórico da conversa. O CRM confere o documento novamente e mantém a tentativa original. Os demais cadastros e faturas no Asaas permanecem intactos.
- Atualize a imagem preservando o banco e os volumes atuais. Não há novas migrações.

## 1.3.5

- Na caixa de entrada do WhatsApp, use Cobrar ou Comercial → Ver cobranças mesmo em contatos sem negociação. Confirme a criação da negociação antes de preencher a cobrança. Consultar o histórico financeiro mantém as negociações removidas fora do funil.
- O cadastro de contatos aceita nome e WhatsApp com a etapa padrão. O formulário orienta a corrigir ou limpar um e-mail inválido.
- Nova conversa abre o editor completo do WhatsApp e reaproveita o histórico. Para um número novo, o CRM salva o contato ao abrir a conversa, sem enviar mensagens.
- Atualize a imagem preservando o banco e os volumes atuais. Não há novas migrações.

## 1.3.4

- Todas as tarefas passa a abrir por padrão e exibe e conta apenas as pendentes. Consulte o histórico em Concluídas.
- As subtarefas aparecem em ordem de prazo sob a tarefa principal, com progresso e opção de recolher o grupo. A lista permite concluir e reabrir tarefas. O botão Voltar às tarefas segue o padrão do CRM.
- Remover do funil fica ao final das guias Atendimento, Comercial e Ficha e Notas da negociação, com confirmação.
- Atualize a imagem mantendo o banco e os volumes atuais. Não há novas migrações.

## 1.3.3

- O CRM avisa quando uma negociação entra no funil e permite abri-la pelo alerta ou por Meu dia. Mudar de etapa no mesmo funil não repete o aviso.
- Administradores autorizados recebem um atalho para revisar envios de formulários com contatos conflitantes. A leitura é individual e a resolução remove a pendência de toda a equipe.
- Atualize a imagem preservando o banco e os volumes. A migração 0148 cria os avisos e inclui revisões pendentes, sem emitir alertas retroativos para negociações já existentes.

## 1.3.2

- Na lista de formulários, o nome recebe sublinhado e a cor de destaque ao passar o mouse ou navegar pelo teclado. O fundo colorido permanece apenas no ícone.
- Atualize a imagem mantendo o banco e os volumes atuais. Não há novas migrações.

## 1.3.1

- Em Seus formulários, a lixeira permite excluir um formulário e suas respostas após confirmação. Os contatos e as negociações permanecem no CRM. Se o formulário mudar ou receber novas respostas, atualize a lista antes de confirmar.
- O botão Voltar aos formulários segue o padrão do CRM e mantém o aviso de alterações não salvas.
- Atualize a imagem mantendo o banco e os volumes atuais. Esta versão dispensa novas migrações.

## 1.3.0

- Formulários ganha um construtor visual com modelos, rascunhos, publicação por link ou incorporação, captura de campanhas e acompanhamento de respostas e negociações. Os webhooks existentes continuam disponíveis em Integrações.
- Configure o destino no funil, o responsável fixo ou em rodízio e o prazo da próxima ação. O botão opcional de WhatsApp permite ao visitante iniciar a conversa.
- Administradores podem renomear o funil pelo Pipeline ou em Funis e conversões. O seletor exibe o nome completo e os filtros se adaptam à largura disponível.
- Atualize a imagem e mantenha o banco e os volumes atuais. Na inicialização, a migração 0147 adiciona as definições e o histórico de respostas de formulários. Veja docs/formularios.md.

## 1.2.38

- O contador de mensagens não lidas exibe o contorno inteiro no menu recolhido.

- Na guia Aguardando, o rótulo e o seletor de SLA ficam alinhados em um único campo com destaque para o filtro ativo.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.37

- No celular, o cabeçalho ganha espaço sob a barra do sistema, o menu mostra só a marca e os atalhos da resposta ficam na mesma linha.

- A lista de campanhas reúne situação, conexão, horário, indicadores e ações em linhas adaptadas à tela.

- Campanhas permite inserir variáveis de contato, CRM e WhatsApp em mensagens, variações, retornos e parâmetros de modelos. A prévia usa dados de exemplo e o envio preenche os valores por destinatário.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.36

- Campanhas permite revisar contatos pendentes e registrar autorizações existentes com origem e data, inclusive ao importar CSV. Descadastros prevalecem nas duas grafias de celular brasileiro.
- O cadastro por link permite aceitar campanhas. A conversa permite inserir um pedido de autorização e reconhecer a resposta explícita.
- Inclui as melhorias do Instagram da versão 1.2.35. Recompile a aplicação. Sem alteração de banco.

## 1.2.35

- A nova conversa do Instagram busca perfis das conversas, permite responder em privado a comentários elegíveis e abre perfis externos pelo nome de usuário.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.34

- A busca de contato e o recebimento de mensagens reconhecem celulares brasileiros com e sem o nono dígito na mesma conexão. Históricos anteriores permanecem preservados.
- A nova conversa mostra a bandeira do Brasil junto ao DDI +55 e usa um botão quadrado com cantos suavizados na Caixa de entrada.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.33

- Identificamos o CRM na consulta à BrasilAPI para corrigir a busca por CNPJ na ficha e no link de cadastro.
- Editar contato e Solicitar dados permanecem lado a lado ao abrir o link de cadastro.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.32

- A Caixa de entrada permite iniciar uma conversa pelo número do WhatsApp e localizar conversas do Instagram pelo nome. Ícones dos canais unificados.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.31

- Os botões Editar contato e Solicitar dados ficam alinhados nos detalhes da conversa, inclusive fora da janela de resposta.
- A caixa de e-mail mostra o total de mensagens por pasta e permite esvaziar a lixeira do CRM com confirmação por conta ou em todas as contas acessíveis.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.30

- No Pipeline, a contagem de negociações e a opção de limpar filtros ficam antes da divisória das ações na barra de filtros do desktop.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.29

- O Pipeline aplica a cor escolhida em cada etapa ao fundo da coluna, cabeçalho, ícone e contador. Os cards mantêm o fundo do tema.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.28

- Em Configurações > Marca, envie a logo horizontal e o ícone separadamente e confira a prévia do menu aberto e recolhido.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.27

- O toque no perfil abre as opções da conta no menu lateral do celular. O perfil fica visível durante a rolagem das seções.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.26

- Padroniza cadastro e recuperação de senha com a tela de login e inclui máscaras de telefone, CPF e CNPJ nos formulários.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.25

- Compacta a faixa de espera no celular e ajusta os atalhos da guia Integrações nos detalhes da conversa.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.24

- Atualiza o visual da Prospecção, com filtros adicionais recolhíveis, cartões de empresas mais compactos e ações agrupadas na ficha.
- Padroniza busca, abordagens, resultados e configurações do módulo. Recompile a aplicação. Sem alteração de banco.

## 1.2.23

- Reorganiza a caixa de entrada com filtro por canal, tempos de espera compactos e ações rápidas nos detalhes da conversa.
- Integra as abas de resposta e nota ao editor e destaca as notas internas com um aviso de privacidade.
- A atualização desde a 1.2.13 também inclui o novo padrão visual do Meu dia, navegação e campanhas, atalhos do Pipeline e identificação das etapas por cor e emoji.
- A imagem aplica automaticamente a migração 0146 na inicialização. Ela adiciona duas colunas opcionais às etapas existentes.

## 1.2.22

- O menu da conta acompanha o tema do CRM e exibe a foto ou as iniciais do usuário no cabeçalho.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.21

- Reordena os indicadores do Pipeline para exibir Em aberto, Ações atrasadas e Valor em aberto.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.20

- Agrupa Follow-up e Etapas na barra de filtros do Pipeline. Em espaços menores, os dois atalhos ficam em Ações.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.19

- Posiciona as ações do Pipeline antes dos indicadores e alinha os três cards à direita em telas amplas.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.18

- Padroniza a criação e edição de campanhas, agrupa os filtros de público e identifica a etapa selecionada no resumo.
- Exibe a cor da etapa do funil em Conversas, Contatos, negociações, Follow-up e regras do Instagram.
- Recompile a aplicação. Usa a coluna de cor existente, sem migração adicional.

## 1.2.17

- Agrupa as ações do Pipeline à direita e separa os indicadores em telas menores. Destaca Gerenciar etapas e mantém o acesso ao construtor de follow-up.
- Recompile a aplicação. Sem alterações de banco.

## 1.2.16

- Compartilha o padrão visual do Meu dia entre indicadores, painéis, navegação, filtros e diálogos da área interna. Mantém os temas da conta e as ações de cada módulo.
- Recompile a aplicação para atualizar os estilos. Esta alteração visual dispensa migração adicional.

## 1.2.15

- Permite escolher cor e emoji por etapa no pipeline e restaurar o padrão. Integra o Follow-up ao acompanhamento da negociação e simplifica o cabeçalho do quadro.
- Aplique a migração 0146 antes de iniciar a nova versão. A imagem aplica a migração na inicialização e preserva as etapas existentes.

## 1.2.14

- Organiza o rodapé do menu expandido com controle de som separado e acesso à conta pelo avatar e nome. Preserva a navegação compacta.
- Atualização sem migrações adicionais. Recompile a aplicação para aplicar o novo visual.

## 1.2.13

- Corrige a preparação do ambiente de teste no Windows: o script local agora encontra o OpenSSL do Git for Windows quando ele não está no PATH.
- Documenta o uso de `curl.exe` no PowerShell e alinha o pnpm local à versão fixada em `package.json` (`corepack enable`).
- Atualização sem migração de banco.

## 1.2.12

- Disponibiliza Agenda, Cobranças Asaas, conexões Uazapi e canais sociais por padrão nos perfis gerenciados do Dokploy.
- Mantém os valores individuais definidos no ambiente da instalação, as permissões do CRM e a ativação dos módulos opcionais.

## 1.2.11

- Adiciona o módulo SLA e Tempo de Resposta, com metas por canal e equipe, horário comercial e feriados.
- Integra os prazos à Caixa de entrada e ao Meu dia. Resultados mostra agilidade por atendente, respostas da Elo e conversão por prazo.
- Aplica a migração 0145 para salvar metas, transferências e encerramentos. O módulo é ativado individualmente em Configurações.

## 1.2.10

- Confere no Instagram comentários que a integração informa estarem indisponíveis e sincroniza a lista do CRM quando a ausência pode ser verificada.
- Permite retirar o comentário apenas da lista do CRM quando o provedor não confirmar a exclusão, preservando o histórico da automação.
- Atualização sem migração de banco.

## 1.2.9

- Alinha as ações de edição de automações do Instagram e evita submeter o formulário antes do carregamento do editor.
- Corrige a confirmação de exclusão de comentários e só remove o comentário da caixa do CRM após confirmação da integração.
- Atualização sem migração de banco.

## 1.2.8

- Preserva a seleção de todas as publicações ao editar e republicar uma automação do Instagram.
- Usa o tom da marca nas regras ativas, na galeria e nas respostas públicas.
- Atualização sem migração de banco.

## 1.2.7

- Melhora os cartões de regras, a galeria e a visualização dos comentários do Instagram.
- Adiciona publicação direta no editor e resume o engajamento em Resultados com acesso ao Direct na Caixa de entrada.
- Corrige o foco no campo de nota interna ao abrir o compositor pelo painel de grupos do WhatsApp.
- Atualização sem migração de banco.

## 1.2.6

- Organiza responsável e visibilidade no painel de grupos do WhatsApp.
- Adiciona lista pesquisável de participantes e atalhos para silenciar o grupo e escrever notas internas.
- Atualização sem migração de banco.

## 1.2.5

- Organiza o Instagram em Automações, Comentários e Resultados, com galeria de posts, Reels e Stories, prévia de mídia e link para a publicação.
- Sincroniza comentários e respostas do post escolhido, adiciona moderação e permite controlar a repetição da campanha por conta e pessoa. As regras existentes continuam limitadas a um disparo por pessoa até serem editadas.
- Adiciona atendimento humano, sugestões com revisão e resposta automática por publicação. Respostas e menções em Stories aparecem com acesso ao Direct quando a conexão envia o evento.
- A migração é aplicada ao iniciar o CRM e preserva o histórico das automações.

## 1.2.4

- Adiciona Automações de Instagram ao menu principal e abre o módulo em uma tela própria.
- Organiza a fila de comentários com fotos de perfil disponíveis, filtro de respostas e publicação inline. A Caixa de entrada do Instagram ganha um atalho para essa fila.
- A migração preserva o histórico e passa a guardar as fotos recebidas da integração e o texto das novas respostas confirmadas.

## 1.2.3

- Exibe nomes nas menções de grupos do WhatsApp e permite selecionar participantes pelo `@` no compositor. O CRM envia a marcação pela Uazapi e aproveita os nomes do grupo e das mensagens recebidas.
- Adiciona variáveis de nome, usuário, conta e automação aos textos do Instagram, com prévia e alternativa para dados ausentes.
- A atualização aplica as migrações automaticamente. Conversas, mensagens e automações existentes são preservadas.

## 1.2.2

- Corrige a renderização das guias Comentários e Resultados com registros carregados do banco.
- Adiciona resultados por automação e período, identificação de quem respondeu ao Direct e acesso à conversa na Caixa de entrada.
- Atribui respostas a partir das mensagens já registradas, inclusive as que não contêm palavras-chave. Atualização sem migração de banco.

## 1.2.1

- Separa os grupos de WhatsApp em uma guia exclusiva da Caixa de entrada, com ordenação pela última mensagem e busca restrita à guia.
- Adiciona controle de som geral, por tipo de conversa e por conversa. Por padrão, grupos recebem avisos silenciosos.
- Atualização sem migração de banco.

## 1.2.0

- Adiciona o módulo Automações de Instagram para contas conectadas pela Meta oficial ou Zernio.
- Configura gatilhos por publicação e palavra-chave, respostas públicas e privadas, entrada em um funil e movimentação por resposta no Direct. A equipe pode acompanhar comentários, falhas e ações no funil.
- A migração preserva conexões, conversas e negociações existentes. Depois de ativar o módulo, conecte ou confira a conta e sincronize os comentários.

## 1.1.0

- Adiciona o módulo Zernio ao catálogo para habilitar Instagram, Messenger, TikTok e a caixa de outras redes por organização. A ativação reutiliza as configurações e credenciais existentes.
- Permite habilitar conversas em grupo por conexão Uazapi. Novas mensagens aparecem na caixa de entrada com o autor disponível e podem ser respondidas pela equipe.
- Atualize preservando os volumes. A migração é automática e deixa os grupos desativados nas conexões existentes.

## 1.0.128

- Inicia a série `MAIOR.MENOR.CORREÇÃO` do WordPane CRM como sucessora da `2.12.1-br.128`.
- Publica a imagem com a tag `1.0.128` e mantém o histórico das versões anteriores. A transição de numeração preserva os volumes e não adiciona migrações ao banco do CRM.

## 2.12.1-br.128

- Corrige a distribuição por digest no Dokploy com um perfil separado para baixar a imagem do CRM sem tentar compilá-la. A Elo mantém seu processo de build e os volumes da instalação continuam vinculados.

## 2.12.1-br.127

- O Compose das instalações gerenciadas aceita a imagem do CRM fixada por digest.
- O workflow de release pode enviar o digest e o commit validados à WordPane Plataforma para distribuição em lotes.
- A distribuição exige a integração de versões configurada na plataforma. Atualize preservando os volumes.

## 2.12.1-br.126

- A lista de tarefas mostra o título da tarefa principal junto da subtarefa para quem pode acessar as duas.
- O painel de subtarefas marca as concluídas com um título riscado e o status Concluída.
- Atualize a imagem preservando os volumes. Esta versão não adiciona migrações.

## 2.12.1-br.125

- Aceita a resposta JSON nula da Uazapi quando a instância ainda não tem webhooks, permitindo concluir o cadastro após o pareamento.
- Atualize a imagem preservando os volumes. Para uma conexão que já foi salva parcialmente, clique em Verificar conexão nos ajustes da Uazapi.

## 2.12.1-br.124

- A tela de instalação inicial segue o layout de tela cheia do login, com formulário acessível e orientação para localizar o código de instalação.
- O Compose de novas instalações contratadas aceita a rede isolada adicionada pelo Dokploy.
- Atualize a imagem para esta versão ou refaça o deploy a partir da branch principal no Dokploy, preservando os volumes da instalação.

## 2.12.1-br.123

- Adiciona a opção `CRM_STRICT_BROWSER_AUTH=true` para isolar os cookies de sessão do CRM e do portal por host e verificar a origem de alterações autenticadas.
- A opção exige a origem HTTPS definida em `APP_BASE_URL`. Ao ativá-la, a equipe e os clientes precisam entrar novamente.

## 2.12.1-br.122

- O Compose de autodeploy para Dokploy gera segredos na primeira instalação e os reutiliza em um volume persistente. Consumidores continuam isolados e as instalações existentes exigem os valores originais.

## 2.12.1-br.121

- Elo é o nome da agente no CRM, no atendimento e nos guias de configuração. A migração 0138 atualiza os perfis com o nome anterior e os perfis padrão sem personalização.

## 2.12.1-br.120

- Nova automação abre o construtor em uma tela própria e exibe a seleção de funil e etapa acima do fluxo.

## 2.12.1-br.119

- Follow-up abre na guia Construtor para quem gerencia automações. Fila de retornos e Histórico aparecem em seguida.
- A lista de automações abre cada cadência em um construtor próprio e preserva o filtro por funil ao voltar.
- A migração 0137 cria as tabelas de automações e retornos no início da aplicação.

## 2.12.1-br.118

- Subtarefas permitem selecionar o lembrete antes de salvar e alinham os campos de responsável, prazo e lembrete.
- Inclui Projetos com tarefas por etapa, tarefas recorrentes e múltiplos responsáveis, e Agro com propriedades, catálogo e cotações.
- Integra o catálogo Uazapi a Propostas, Agro, Cardápio e carrosséis. Organiza os módulos por nome e exibe registros de negócios na conversa.
- Amplia Advocacia com DJEN e DataJud, adiciona pedidos de lojas e produtos digitais e reorganiza o portal, a agenda pública e a Área de clientes da WordPane.
- A implantação aplica as migrações do CRM 0125 a 0136 ao iniciar a aplicação.

## 2.12.1-br.117

- Permite escolher o lembrete ao criar uma subtarefa e indica quando o prazo precisa ser preenchido.
- A lista de subtarefas oferece uma opção de tentar novamente após falha de carregamento.

## 2.12.1-br.116

- Catálogo nativo Uazapi por conexão WhatsApp Business, com consulta e publicação de produtos de Propostas, Agro e Cardápio e Pedidos.
- Seleção de produtos para carrosséis em conversas, mensagens agendadas, modelos e campanhas Uazapi.

## 2.12.1-br.115

- Configurações ordena os módulos ativos e os disponíveis para ativar pelo nome em português.

## 2.12.1-br.114

- Agro em Negócios com propriedades, contatos, cultura, safra e atalhos para conversar e planejar visitas.
- Catálogo compartilhado com Propostas, cotações vinculadas à propriedade e seleção de produtos para carrosséis Uazapi.
- A migração cria as tabelas do Agro e acrescenta um vínculo opcional às propostas existentes.

## 2.12.1-br.113

- Advocacia consulta publicações do DJEN por processo, OAB com UF ou nome da parte e permite registrá-las no histórico do caso.
- Os módulos de negócios compartilham as guias, os cabeçalhos, os indicadores e a rolagem do padrão visual de Projetos.

## 2.12.1-br.112

- Atendimento do portal ganha rolagem, lista de acessos paginada e filtro pelo contato ao abrir a partir da conversa.

## 2.12.1-br.111

- Aparência ganha temas, fontes, fundos para conversas e a opção de manter somente a faixa de clientes aguardando.
- Marca permite editar a mensagem de boas-vindas do portal e pré-visualizar a aba do navegador. Os cards da Agenda ganham um fundo suave baseado no tipo de compromisso.

## 2.12.1-br.110

- Renova o login e a visão do cliente no portal e reorganiza a área interna de atendimento, acessos e convites.

## 2.12.1-br.109

- Área de clientes da WordPane com consulta por categoria e filtros, conversão manual de mensagens em tickets e abertura automática opcional após tempo sem resposta.

## 2.12.1-br.108

- Pedidos de lojas e compras de produtos digitais abrem em uma janela de consulta na conversa, com filtros, busca, paginação e seleção de dados para o rascunho da resposta.

## 2.12.1-br.107

- Projetos deixa de exibir a etiqueta Negócios em Configurações → Módulos.

## 2.12.1-br.106

- Projetos usa o fundo padrão dos módulos, com destaque nos cabeçalhos e estados.

## 2.12.1-br.105

- Projetos ganha uma revisão visual da carteira, das guias e dos diálogos. As tarefas mostram prazo e responsáveis na guia Tarefas e nas etapas.

## 2.12.1-br.104

- Projetos exibe tarefas por etapa em lista e quadro, com prazo e movimentação. O histórico abre com datas no fuso da empresa.

## 2.12.1-br.103

- Tarefas recorrentes com antecedência e lembretes, responsáveis adicionais e controle das próximas ocorrências.

## 2.12.1-br.102

- Adiciona Projetos como módulo independente. Reaproveita contas e entregas de Agências e integra propostas aceitas, tarefas, agenda, Meu dia, conversas e portal.
- Inclui modelos de etapas, quadro de acompanhamento, horas e custos, links, histórico e cotas mensais de manutenção compartilhadas por conta.

## 2.12.1-br.101

- Adiciona Vendas para retomar no Meu dia, com orçamentos sem resposta, propostas perto da validade e cobranças pendentes após o aceite.
- O vendedor pode preparar uma resposta editável ou criar uma tarefa vinculada. O Meu dia avisa quando uma cobrança acompanhada é confirmada, e Resultados mostra negociações retomadas e valores confirmados no período.

## 2.12.1-br.100

- Separa o fechamento com e sem convite de avaliação na Caixa de entrada e simplifica o texto do convite.
- A confirmação de resolução da Área de clientes é opcional, com tempo de espera configurável. Ela respeita a pausa da IA, o atendimento humano e a atividade recente na conversa.

## 2.12.1-br.99

- Simplifica o agendamento público: mostra somente as datas com disponibilidade e agrupa os horários do dia escolhido por período.

## 2.12.1-br.98

- Redesenha a página pública de agendamento com calendário semanal, horários selecionáveis, confirmação da reserva e uma visão diária no celular.

## 2.12.1-br.97

- Adiciona a Greenn em Lojas integradas → Produtos digitais. O webhook recebe mudanças de venda e assinatura e usa o mesmo card de pedidos nas conversas.
- A migração é aditiva. Use o Webhook Token e configure o endereço de entrega nos produtos da Greenn.

## 2.12.1-br.96

- Adiciona Hotmart, Kiwify, Eduzz, Monetizze, Cakto e Perfect Pay em Lojas integradas → Produtos digitais.
- Recebe eventos autenticados de compras e assinaturas e exibe os registros no painel Pedidos da conversa. O comprador pode ser associado por telefone, e-mail ou documento sem conflitos.
- A migração aditiva é aplicada ao iniciar o CRM. Configure o webhook de cada plataforma na conta do vendedor.

## 2.12.1-br.95

- Organiza a lista de casos de Advocacia em linhas com situação compacta, informações do cliente e acesso direto à ficha.
- Mostra registros dos oito módulos de negócios no painel Detalhes da conversa, agrupados por módulo e limitados aos vínculos do cliente e às permissões do atendente.

## 2.12.1-br.94

- Adiciona o módulo Lojas integradas para consultar pedidos de Nuvemshop, WooCommerce, Shopify, Shopee, Mercado Livre, Loja Integrada e Yampi no painel Detalhes da conversa.
- Exibe pagamento, entrega, itens e rastreio quando a loja fornece esses dados. O vínculo usa o telefone disponível ou confirmação por um administrador.
- A migração aditiva é aplicada ao iniciar o CRM. Ative em Configurações → Módulos e use credenciais com permissão de leitura para cada loja.

## 2.12.1-br.93

- Organiza Advocacia em seções por caso com vários processos, central de prazos com revisão, checklist de documentos no portal, minutas, assinaturas, horas e despesas.
- Integra prazos à Agenda e ao Meu dia, e adiciona indicadores jurídicos em Resultados.
- Adiciona a consulta manual do DataJud e o envio para assinatura pela Autentique após configurar as credenciais.
- A migração aditiva é aplicada no arranque. Os prazos e as referências já cadastrados são preservados.

## 2.12.1-br.92

- Adiciona o módulo Avaliações de atendimento, com convite no fechamento de conversas de WhatsApp, lista de notas de 1 a 5 e comentário opcional por link.
- Inclui indicadores por atendente e tipo de atendimento, filtros por conexão e acompanhamento de notas baixas em Resultados.
- A migração aditiva é aplicada ao iniciar o CRM. O envio automático começa desativado e pode ser configurado em Configurações → Módulos.

## 2.12.1-br.91

- Destaca o responsável pelo atendimento e a próxima ação no painel Detalhes da Caixa de entrada.

## 2.12.1-br.90

- Marca cada mensagem recebida como lida ao abrir seu conteúdo na Caixa de e-mail. Mensagens recolhidas conservam seu estado e a pasta Não lidos é atualizada.
- Ao reiniciar, uma migração guarda o estado de leitura por mensagem e preserva as conversas já marcadas como não lidas.

## 2.12.1-br.89

- Permite ativar a assinatura do atendente nas respostas de texto de cada conversa.
- Adiciona ritmo natural configurável para as respostas de texto da IA, com pausa curta e revalidação do atendimento antes do envio.
- Ao iniciar, aplica migrações aditivas à conversa e ao perfil do agente.

## 2.12.1-br.88

- Exibe mensagens interativas, agenda e cobrança na barra de resposta quando disponíveis, com o mesmo layout em produção e na demonstração.

## 2.12.1-br.87

- Formatação nativa nas mensagens de WhatsApp nos compositores do CRM.
- Editor visual de descrições e comentários de tarefas, com suporte a títulos, listas, citações, sublinhado e menções.
- Data de nascimento em um campo ao lado do CPF, com ano opcional.
- Ao iniciar o contêiner, a migração acrescenta campos opcionais para a formatação de tarefas. As descrições e os comentários em texto puro continuam disponíveis.

## 2.12.1-br.86

- Agenda botões e carrosséis nas conversas do WhatsApp conectadas pela Uazapi.
- Mantém o tipo de conteúdo no histórico e mostra o status na Agenda.

## 2.12.1-br.85

- Permite gravar ou anexar um áudio para envio agendado por WhatsApp na Agenda da conversa.
- Exibe o agendamento de áudio no histórico da conversa e acompanha o status na Agenda.

## 2.12.1-br.84

- Padroniza a navegação, os indicadores e as seções dos oito módulos de negócios.
- Ajusta o layout de filtros, agendas e fila de pedidos para diferentes larguras.

## 2.12.1-br.83

- Adiciona o módulo Cardápio e Pedidos com lojas públicas, tamanhos e adicionais, checkout, retirada, entrega e fila de cozinha.
- Integra Pix via Asaas, carrinhos da NEA, atualizações por WhatsApp e indicadores de pedidos.
- Adiciona conector iFood para configuração e homologação, desabilitado por padrão.
- Inclui Portal do cliente, novo PDF de propostas e melhorias no cadastro do cliente dentro da proposta.
- Inclui Academias, Agências, Estéticas, Barbearias, Pet shops, Clínicas e Advocacia como módulos ativáveis.
- Acrescenta automação de aniversários, login em tela cheia, recuperação de senha e entrada por código de e-mail quando habilitada.
- Inclui melhorias na Caixa de entrada, na NEA e em Integrações e IA.

## 2.12.1-br.82

- Adiciona Advocacia com triagem, revisão de conflitos, casos, documentos, permissões e portal.
- Integra Advocacia com conversas, e-mail, Pipeline, Propostas, Financeiro, Agenda, Meu dia e Tarefas.
- Identifica os sete módulos setoriais com a etiqueta Negócios.

## 2.12.1-br.81

- Adiciona Agências, Estéticas, Barbearias, Pet shops e Clínicas como módulos ativáveis.
- Integra os registros dos nichos com contatos, Agenda e Portal do cliente, conforme as permissões de cada fluxo.
- Ajusta o espaçamento dos filtros de Assinaturas no Financeiro.
- As migrações desta versão são aditivas. Os módulos começam desativados.

## 2.12.1-br.80

- Adiciona data de nascimento opcional e automação de aniversário com Meu dia, tarefas e WhatsApp autorizado.
- Adiciona Academias com unidades, planos, matrículas, recorrência, aulas experimentais, turmas, vagas, frequência e check-in por QR Code.
- Integra turmas com Agenda, matrículas com Pipeline e Financeiro, e reservas com o Portal do cliente.
- A migração 0109 adiciona as tabelas de academias e a automação de aniversários. Academias e envio de felicitações começam desativados.

## 2.12.1-br.79

- Adiciona o módulo Portal do cliente com acesso por convite e código de e-mail, solicitações com anexos, financeiro, propostas, serviços e atualização de cadastro.
- Vincula solicitações a tarefas internas e envia avisos de atendimento pelo SMTP configurado no CRM.
- Redesenha a seção Cliente do editor e o PDF comercial das propostas.
- A migração 0108 cria o armazenamento do portal. Habilite o módulo e configure o SMTP para entregar os convites.

## 2.12.1-br.78

- Corrige a abertura de Integrações e IA ao exibir datas de sincronização da Caixa de e-mail e de briefings da Prospecção.

## 2.12.1-br.77

- Permite personalizar a descrição do CRM na aba do navegador e nos metadados da página e do aplicativo instalado.

## 2.12.1-br.76

- Adiciona a opção de entrar com código enviado por e-mail quando o proprietário a habilita nas configurações SMTP.
- A migração cria o armazenamento de códigos de uso único e mantém a opção desativada nas instalações existentes.

## 2.12.1-br.75

- Reabre a conversa após um envio da equipe e atualiza a Caixa de entrada, mantendo o atendimento com o responsável atual.
- Exibe o link de recuperação de senha no login e orienta o usuário quando o envio de e-mail ainda não está configurado.

## 2.12.1-br.74

- Redesenha o login em tela cheia no desktop, com apresentação do CRM à esquerda e formulário de acesso à direita. No celular, prioriza o formulário e usa a marca configurada.

## 2.12.1-br.73

- Adiciona regras de cotação da NEA por funil, com registro da mensagem do cliente, identificação de produto, tarefa comercial e rascunho de proposta para revisão.
- Acrescenta o copiloto de atendimento à Caixa de entrada para preparar respostas e retomadas editáveis.
- Reúne conexões, permissões e acesso externo em Configurações → Integrações e IA.
- Mostra cotações para revisar, rascunhos da NEA e negociações sem próximo passo com prazo no Meu dia.
- A atualização aplica automaticamente a migração que registra as execuções do fluxo de cotação e corrige o formato de regras já salvas.

## 2.12.1-br.72

- Adiciona a pesquisa de empresas e o briefing comercial na Prospecção, com fatos referenciados, perguntas e hipóteses ligadas ao serviço da abordagem.
- Compartilha o histórico com a negociação vinculada no Pipeline e usa as credenciais e os limites de pesquisa do Apify já configurados no módulo.
- A atualização aplica a migração do histórico de briefings no início do serviço.

## 2.12.1-br.71

- Reúne pendências urgentes, propostas e cobranças no Meu dia com atalhos aos registros e ao Financeiro filtrado.
- Acrescenta propostas, campanhas e e-mails previstos ao Planejamento e permite alternar entre pendências pessoais e da equipe conforme as permissões.

## 2.12.1-br.70

- Redesenha os cards das conversas da Caixa de entrada com prévia em destaque, etapa e conexão na mesma linha e indicador de conversa fixada no avatar.

## 2.12.1-br.69

- Redesenha os Detalhes das conversas no padrão visual do Meu dia, com atalhos de cadastro e estado do atendimento em destaque.
- Mostra o prazo e o responsável pela próxima ação e reúne as ações comerciais em uma seção de negociação recolhível.
- Adiciona um atalho para a Agenda da conversa no painel de Detalhes.

## 2.12.1-br.68

- Exibe na Agenda a validade de propostas enviadas, o início programado ou o primeiro disparo de campanhas, e-mails agendados e retornos de prospecção antes da conversão em negociação.
- Inclui filtros e atalhos para os registros de origem, conforme o acesso aos módulos.

## 2.12.1-br.67

- Atualiza a navegação e a lista da Caixa de e-mail, com o indicador da conversa separado da caixa de seleção.
- Organiza as mensagens em uma linha do tempo recolhível e identifica as respostas pela referência registrada.
- Exibe todos os filtros de situação da Caixa de entrada sem rolagem horizontal e com navegação pelo teclado.

## 2.12.1-br.66

- Corrige o contraste do cabeçalho da edição de tarefas e organiza dados, planejamento, vínculos e ações em cartões responsivos no padrão do Meu dia.
- Redesenha a lista e os detalhes das tarefas com linha do tempo, cartões de resumo e comentários no padrão do Meu dia.
- Ajusta o contraste do selo “Sem conjunto de dados” em Conversões de anúncios.

## 2.12.1-br.65

- Leva a identidade visual do Meu dia à Caixa de entrada, à Caixa de e-mail e aos módulos do CRM, com cabeçalhos, ações e diálogos adaptados ao contexto de cada tela.
- Atualiza a tela de login, os fluxos de acesso e instalação e os modelos de e-mail de conta e de teste SMTP.
- Atualização compatível com a instalação e as configurações existentes, sem migração de banco de dados nesta versão.

## 2.12.1-br.64

- Redesenha o Meu dia para destacar prioridades, agenda e os próximos compromissos nos três períodos.
- Atualiza o visual das integrações e padroniza diálogos e confirmações da Caixa de entrada, Agenda, Agente e Configurações.

## 2.12.1-br.63

- Unifica cabeçalhos, navegação, listas, formulários e diálogos dos módulos no padrão visual do Pipeline e de Contatos.
- Aplica a mesma identidade aos fluxos de acesso, instalação, cadastro e faturamento.

## 2.12.1-br.62

- Corrige o arraste dos cartões do Pipeline dentro da mesma etapa e mantém a ordem ao recarregar o quadro.

## 2.12.1-br.61

- Reorganiza a listagem de Contatos, seus filtros, ações e ficha de cadastro.
- Padroniza as janelas de Contatos e do Pipeline, incluindo o gerenciamento de etapas e a confirmação de remoção da negociação.

## 2.12.1-br.60

- Refina o Pipeline com cabeçalho e filtros compactos, totais junto às etapas e cartões que destacam cliente, valor e próxima ação.
- Resume etapa e valor no painel da negociação e destaca prazo e responsável pela próxima ação.

## 2.12.1-br.59

- Permite excluir tarefas pela lista ou pelo editor, com confirmação e acesso restrito ao criador ou responsável com permissão de operação.

## 2.12.1-br.58

Atualização acumulada a partir da 2.12.1-br.47 em produção.

- Amplia os relatórios de Resultados e adiciona automação por funil, permissões para API e MCP, e notificações de menções internas.
- Reorganiza o compositor de conversas, a Agenda, a Área de clientes, o login e telas de Configurações.
- Adiciona seleção em lote na Caixa de e-mail.

- Mostra o indicador nativo de gravação enquanto a IA prepara uma nota de voz no WhatsApp conectado via Uazapi.
- Ajusta a largura dos filtros de Resultados em telas pequenas.

## 2.12.1-br.57

- Amplia Resultados com indicadores de Pipeline, Prospecção, Propostas, Atendimento, Campanhas, Financeiro, Agenda e Tarefas, com filtros por período, comparação e links para os registros.
- Alinha o editor de notas internas ao de respostas e mantém o aviso de visibilidade para a equipe.

## 2.12.1-br.56

- Adiciona modos Manual, Sugestões e Automático por funil, com critérios de qualificação por etapa.
- Exibe sugestões da IA nas negociações para aplicar ou dispensar e permite avançar após o aceite de uma proposta.

## 2.12.1-br.55

- Centraliza API, MCP, webhooks e atividade em Integrações, com permissões por módulo e validade das chaves.
- Adiciona tarefas, prospecção e propostas às integrações, além de webhooks assinados de criação de contato, mudança de etapa e aceite de proposta.
- Adiciona orientações de atendimento, prospecção, vendas e integrações ao perfil da Nea, com consulta opcional ao catálogo de Propostas.
- Reorganiza o compositor com abas, campo de mensagem e barra de ações, e exibe as marcas dos canais nos avatares da Caixa de entrada.

## 2.12.1-br.54

- Adiciona menções à equipe em notas internas da Caixa de entrada, Pipeline e Caixa de e-mail, e em comentários internos de Prospecção e Propostas.
- Centraliza as notificações de menções no Meu dia e nos avisos do CRM, com acesso direto à nota e respeito às permissões de cada registro.

## 2.12.1-br.53

- Redesenha o login com uma apresentação dos módulos, formulário em destaque e controle de visibilidade da senha.
- Exibe os compromissos do mês abaixo do calendário, seguindo as visualizações de dia e semana.

## 2.12.1-br.52

- Permite definir um funil principal por organização. Novos contatos que entram no pipeline sem etapa indicada começam na primeira etapa aberta desse funil.
- Atualiza o visual das configurações de Aparência, Modelos, Respostas rápidas e Equipe.

## 2.12.1-br.51

- Alinha a lista de compromissos da Agenda ao período selecionado, organiza o ano por mês e corrige o contorno de seleção do domingo na semana.

## 2.12.1-br.50

- Redesenha as configurações de Marca do CRM e Funis e conversões com seções responsivas, prévia da identidade e painéis por plataforma de anúncios.

## 2.12.1-br.49

- Move o botão Área de clientes para Ações da conversa no painel de detalhes, quando a integração está ativa.

## 2.12.1-br.48

- Adiciona seleção de conversas na Entrada de e-mails, com envio à lixeira das selecionadas, da página inteira ou de todos os resultados da conta e busca.

## 2.12.1-br.47

- Adiciona a lixeira recuperável da Caixa de e-mail no CRM.
- Exibe os e-mails em HTML com imagens incorporadas, opção para carregar imagens externas e visualização em texto.
- Ordena as conversas e suas mensagens da mais recente para a mais antiga.
- A primeira sincronização após a atualização revisita o histórico configurado da conta para recuperar as versões HTML disponíveis no servidor IMAP.

## 2.12.1-br.46

- Organiza a Área de clientes em guias individuais de Serviços, Faturas, Chamados e Cadastro com o layout do editor de contatos.

## 2.12.1-br.45

- Atualiza componentes de autenticação, Next.js e a cadeia de testes com correções de segurança. O desenvolvimento local com pnpm requer Node.js 22.13 ou superior.
- Protege o login contra incorporação em outros sites, ativa HSTS e usa o IP informado pelo proxy confiável no limite de requisições.
- O receptor de releases do Dokploy verifica um backup antes de trocar a imagem e pode reinstalar a versão anterior se a implantação falhar. Atualize o receptor no servidor antes da publicação. O backup do banco fica disponível para restauração manual.

## 2.12.1-br.44

- Adota a nova ordem padrão do menu, com separadores antes de Financeiro e Guia de início. A personalização de cada usuário é mantida.

## 2.12.1-br.43

- Atualiza os pop-ups de escrita e resposta de e-mail com cabeçalho padrão, campos opcionais recolhíveis e ações fixas no rodapé.

## 2.12.1-br.42

- Corrige o salvamento do menu personalizado com a Caixa de e-mail e padroniza os controles do organizador.

## 2.12.1-br.41

- Corrige a rolagem vertical da lista e da leitura de e-mails em conversas longas.

## 2.12.1-br.40

- Permite definir acesso individual ou compartilhado às conexões de WhatsApp, Instagram, Messenger, TikTok e Zernio em Configurações → Equipe → Acesso às conexões.
- Aplica a regra na Caixa de entrada, contatos, conversas vinculadas e envios por conta. As caixas de e-mail do CRM têm acesso por membro nas configurações do módulo.

## 2.12.1-br.39

- Corrige a altura do cabeçalho da Caixa de e-mail em telas altas.

## 2.12.1-br.38

- Caixa de e-mail opcional com contas IMAP/SMTP, permissões por conta, caixa de entrada, busca, respostas, anexos, rascunhos, agendamento e notas internas.
- Vínculos de e-mails com Contatos, Pipeline, Tarefas, Agenda, WhatsApp e Prospecção.
- Ative o módulo em Configurações → Módulos e conecte as contas de atendimento e comercial.

## 2.12.1-br.37

- Completa dados cadastrais por CNPJ e endereço por CEP na ficha de Contatos e no link público de cadastro.
- Preserva dados preenchidos manualmente e usa a razão social registrada em novas propostas e novas fichas de faturamento.
- Redesenha o formulário público com a marca da empresa, layout responsivo e opções adicionais recolhidas.

## 2.12.1-br.36

- Adiciona voz da IA no WhatsApp, com ElevenLabs, seleção de modelo e voz e prévia em Configurações → IA.
- Permite escolher resposta por voz após áudio ou em todas as respostas, com apresentação personalizada e opção de enviar os detalhes por escrito.
- Permite gerar áudio a partir de abordagens da Prospecção e anexar notas de voz a campanhas Uazapi.

## 2.12.1-br.35

- Adiciona Configurações → E-mails do CRM, com SMTP protegido por TLS, teste de envio e prévia dos modelos com a marca do painel.
- Envia boas-vindas para contas criadas manualmente e permite convidar pessoas da equipe por e-mail para que definam a senha.
- Oferece redefinição na tela de login depois de ativar o SMTP, com links de uma hora e uso único.

## 2.12.1-br.34

- Adiciona Configurações → Equipe → Permissões, com perfis por pessoa, grupos, triagem e níveis de acesso por módulo.
- Permite marcar conversas como confidenciais e compartilhar o acesso com pessoas específicas. Caixa de entrada, busca, vínculos de tarefas, Agenda e Meu dia consultam as regras de visibilidade no servidor.
- A migração preserva os acessos atuais até a aplicação de um perfil ou a criação de uma conversa confidencial. Superfícies que ainda consultam registros agregados ficam indisponíveis para usuários sujeitos ao escopo por conversa.

## 2.12.1-br.33

- Permite escolher o lembrete no formulário de nova tarefa e informa quando é necessário definir um prazo.

## 2.12.1-br.32

- Abre a ação Adicionar à campanha no painel da ficha da empresa, seguindo o padrão das demais ações de Prospecção.
- Reorganiza a ficha da empresa com canais de contato em destaque, cadastro agrupado e acompanhamento comercial ao lado.

## 2.12.1-br.31

- Sugere o mapeamento do cadastro e dos campos extras a partir de um exemplo do formulário. Permite editar integrações ativas e preenche a ficha do contato a cada envio.
- Vincula envios aos contatos existentes quando telefone ou e-mail permitem identificar o cadastro. Registra envios ambíguos para revisão.
- Aumenta a largura da Agenda da conversa em telas com espaço para manter os nomes das opções em uma linha.

## 2.12.1-br.30

- Mantém a rolagem dentro dos pop-ups da conversa e estabiliza o tamanho dos cards ao alternar as opções de agendamento.

## 2.12.1-br.29

- Move o link para o cliente escolher o horário para a janela Agenda da conversa, junto do Google Meet.
- Padroniza os pop-ups de Agenda, Mensagem interativa e Cobranças com o cabeçalho da Próxima ação.

## 2.12.1-br.28

- Exibe os atalhos de mensagem interativa, agenda e cobrança diretamente na barra de resposta do simulador local.

## 2.12.1-br.27

- Permite adicionar, mover e remover separadores em Organizar meu menu, mantendo as preferências já salvas e a opção de restaurar o padrão.
- Destaca Abrir fatura e Ver oferta como botões de ação no Financeiro.

## 2.12.1-br.26

- Reorganiza o Financeiro com cartões de cobranças, indicadores por situação e navegação visual entre cobranças e assinaturas.
- Atualiza o diretório de contatos com filtros agrupados, registro mais legível, ações alinhadas e paginação junto à lista.
- Ajusta o espaço dos filtros de tarefas em telas pequenas.

## 2.12.1-br.25

- Reorganiza a lista de tarefas com grupos por data, cartões de atividade e destaque para prazo e situação.
- Atualiza os detalhes da tarefa com ações no cabeçalho, resumo de responsáveis e prazos, e seções próprias para subtarefas, comentários, listas, vínculos e anexos.

## 2.12.1-br.24

- Reorganiza o painel de negociação do Pipeline nas seções Atendimento, Comercial e Ficha e Notas. Destaca o funil e a etapa atual e agrupa as ações de acompanhamento e faturamento.
- Exibe a próxima ação e a transferência de funil em cartões expansíveis e apresenta o histórico com ícones por tipo de registro.

## 2.12.1-br.23

- Corrige textos residuais em espanhol e traduz nomes de etapas legadas e os respectivos rótulos do histórico do pipeline.
- Redesenha a listagem de propostas, o editor e os detalhes para destacar cliente, validade, vencimento e valor.
- Organiza campanhas em cartões pesquisáveis, com público, envios e respostas. A prévia da primeira mensagem fica no resumo do editor.
- Reorganiza o Meu dia em um painel de indicadores, uma linha do tempo e uma coluna de atendimento e tarefas nas três visões de período.

## 2.12.1-br.22

- Aplica o acabamento visual da Agenda aos cabeçalhos e painéis das principais áreas do CRM, incluindo atendimento, vendas, tarefas, financeiro, configurações e páginas de entrada.

## 2.12.1-br.21

- Atualiza a Agenda nas visões Dia, Semana, Mês e Ano, com filtros por tipo, contagem por data e detalhes dos compromissos.
- Padroniza o calendário de reuniões, a lista de agendamentos e a janela de bloqueio de horários.
- Remove a legenda WhatsApp · Uazapi abaixo do campo de resposta.

## 2.12.1-br.20

- Exibe telefones brasileiros com DDD entre parênteses e mantém o nome da conexão no cabeçalho da conversa.
- Atribui uma conversa sem responsável à pessoa que enviar uma resposta pela caixa de entrada.
- Mantém Informações do atendimento na aba da ficha em Editar contato.

## 2.12.1-br.19

- Melhora a leitura dos campos do contato e coloca Informações do atendimento como primeira opção de Ações da conversa.
- Alinha foto, nome e identificação do canal na conversa. O responsável passa a ser gerenciado em Acompanhamento do cliente.
- Adiadas entra na faixa de filtros da Caixa de entrada, com rolagem lateral e acesso direto às conversas adiadas.

## 2.12.1-br.18

- A antiga ficha passa a se chamar Informações do atendimento e pode ser consultada e editada em Acompanhamento do cliente e na aba dedicada de Editar contato.

## 2.12.1-br.17

- Reorganiza o seletor de pausa da IA nos detalhes da conversa e renomeia o atalho para Valor da negociação.

## 2.12.1-br.16

- Deixa Editar contato visível junto à ação de cadastro em Acompanhamento do cliente.

## 2.12.1-br.15

- Compacta Detalhes da conversa. O cadastro se expande no próprio painel, a ficha fica em Informações do contato e o funil e as observações abrem sob demanda.
- Padroniza o ícone de Propostas e a tipografia da solicitação de cadastro com o tema. Na troca de funil, o seletor lista as etapas abertas que podem receber a negociação.

## 2.12.1-br.14

- Move a solicitação de cadastro para Ações da conversa, em Acompanhamento do cliente. Quando o cliente preenche o cadastro, a mesma ação dá acesso aos dados enviados.
- Exibe Área de clientes no cartão do contato quando a integração está ativa.

## 2.12.1-br.13

- Padroniza o botão de fechar o pop-up de cobranças na conversa com o ícone de Próxima ação.

## 2.12.1-br.12

- Reúne as ações nos Detalhes da conversa em Acompanhamento do cliente, com os grupos Retornos e agenda e Negociação.

## 2.12.1-br.11

- Atualiza o pop-up de Próxima ação com o nome do contato, formulário responsivo e lembrete destacado.

## 2.12.1-br.10

- Padroniza os botões dos detalhes da conversa e explicita a edição do contato, o estado do atendimento, o funcionamento do adiamento e o link de agendamento.

## 2.12.1-br.9

- Restaura o painel contínuo de Detalhes da conversa e reúne propostas, próxima ação e cobranças no mesmo cartão. Atendimento, Pipeline, agenda e ficha voltam a aparecer na ordem usada em produção.
- Preserva o popup da Área de clientes, a edição do cadastro e o feedback ao salvar observações.

## 2.12.1-br.8

- O GitHub Actions implanta a imagem de cada release no Dokploy depois que as verificações do mesmo commit passam na `main`. O workflow confirma a versão em produção pelo endpoint de saúde do CRM.

## 2.12.1-br.7

### Implementações

- A Área de clientes abre um popup responsivo com serviços, faturas em aberto, chamados e cadastro. A solicitação de dados e o preenchimento pelo portal ficam na coluna Cadastro.
- Os painéis da Caixa de Entrada e do Pipeline têm seções por abas. O Pipeline ganha busca, filtros de responsável e prioridade, além de destaque para ações atrasadas.
- A Agenda abre o bloqueio de horário na data selecionada. O botão Adiadas da Caixa de Entrada abre uma lista que inclui retornos futuros.
- Cabeçalhos padronizados, ação de conversa contextual nos Contatos, menu de ações compacto no chat e acesso direto à Uazapi nas Configurações quando habilitada.

### Correções

- O filtro Hoje do Meu Dia respeita o período. Conversas adiadas para outras datas ficam acessíveis pela lista Adiadas.
- Os painéis exibem um aviso quando o salvamento das observações falha e permitem tentar novamente.

### Atualização

- Ao atualizar da versão 2.12.1-br.6, reutilize as variáveis de ambiente, o banco e os volumes existentes. Use o Nea 2.0.2-br.7.

## 2.12.1-br.6

- O agente Nea reaproveita a transcrição de áudios recebidos e usa o provedor de áudio do CRM quando precisa transcrever.
- Corrige chamadas com ferramentas do GPT-6 Luna na OpenAI e limita a digitação na Uazapi, encerrando o indicador no repasse à equipe.
- Para atualizar a partir de 2.12.1-br.5, atualize o CRM e o Nea (2.0.2-br.7) juntos, reaproveitando o banco e os volumes da instalação.

## 2.12.1-br.5

- Corrige o teste da conexão com a API oficial da OpenAI e informa separadamente falhas de modelo e de cota.
- Permite escolher OpenAI ou OpenRouter e configurar uma chave e um modelo para cada etapa de áudio.
- Para atualizar a partir de 2.12.1-br.4, mantenha o banco e os volumes existentes. A migração preserva a OpenRouter nas configurações de áudio existentes.

## 2.12.1-br.4

- Contatos ganham ficha de pessoa ou empresa, edição do telefone, canais digitais, endereço e pessoas de referência.
- O módulo Propostas reúne catálogo de produtos, itens avulsos, página de aceite e PDF. A proposta aceita gera uma cobrança no Asaas vinculada ao atendimento e à agenda.
- Para atualizar a partir de 2.12.1-br.3, reutilize o banco e os volumes existentes. As migrações são aplicadas na inicialização. Ative Propostas em Configurações → Módulos quando quiser disponibilizar o recurso à equipe.

## 2.12.1-br.3

- Modelos de botões e carrosséis compartilhados pela equipe no editor de mensagens da Uazapi.

## 2.12.1-br.2

A identidade WordPane aparece na instalação, no primeiro acesso, na interface e nos ícones. As cobranças Asaas enviadas pela Uazapi levam um botão para abrir a fatura. O projeto inclui um ambiente de teste local e publicação de imagens versionadas a partir do GitHub.

Para atualizar a partir de 2.12.1-br.1, reutilize o banco, o volume de mídia e as variáveis da instalação. Consulte o [guia de atualização](INSTALL-IA.md#verificação-e-atualização).

## 2.12.1-br.1

Primeira edição brasileira com atendimento pela Uazapi, conversas adicionais pelo Zernio e cobranças Asaas vinculadas às ofertas do pipeline.

## Histórico do projeto de origem

[Notas originais da base e autoria](docs/historico-base.md)
