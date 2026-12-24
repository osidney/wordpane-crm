# Especialista em tráfego pago

Em Marketing → Análises com IA → Especialista em tráfego, o proprietário acompanha uma campanha por vez. Os filtros de conta, período e moeda continuam valendo.

## Análise e atendimento

- Confira a última sincronização. Quando houver falhas ou pouco histórico, revise os dados antes de decidir sobre o investimento.
- Use **Conferir equipe** para ver leads, qualificados e vendas por responsável atual da conversa mais recente de cada lead atribuído. Um repasse de atendimento pode modificar a distribuição. Essa leitura não identifica necessariamente quem fechou cada venda.
- **Analisar com Enzo** envia ao modelo autorizado os indicadores agregados da campanha e dos cinco criativos de maior gasto. Nomes, mensagens e identificadores dos clientes não entram nessa análise. No simulador local, o diagnóstico usa regras locais. A execução com o provedor consome créditos conforme as configurações da Central de IA.
- **Criar tarefa** registra um acompanhamento interno. **Planejar missão** abre um rascunho em Agentes de IA. Simule antes de salvar. O radar de anúncios inclui problemas de sincronização, proteções a revisar e campanhas com gasto e pelo menos mil impressões sem cliques nos sete dias completos anteriores. As missões podem criar tarefas, conforme o plano autorizado. O controle de anúncios tem autorização própria.

## Simulação de verba

A simulação compara campanhas da mesma plataforma, conta e moeda. Exige investimento e no mínimo cinco leads em cada campanha, com ao menos um qualificado na origem. A candidata deve ter duas vendas ou mais, ROAS superior ao da origem e acima de um. A parcela considerada chega a 20% do investimento histórico da origem, limitada a 20% do gasto da candidata. O total é conservado. O exercício não prevê novas vendas nem altera os orçamentos.

## Controle e autorização

Comece com alterações externas desligadas. Revise permissões com uma conta de homologação e confirme a correspondência entre conta, campanha, moeda e fuso. O simulador local bloqueia qualquer escrita externa.

1. A configuração `MARKETING_ZERNIO_WRITES=1` habilita o controle assistido via Zernio. Cada revisão manual expira em dois minutos. Pausa e retomada estão disponíveis para campanhas compatíveis do Google, Meta, TikTok e X. O ajuste assistido do orçamento diário está restrito ao Google. Consulte **Alterações assistidas** após atualizar o histórico.
2. O monitoramento automático também requer `MARKETING_ADS_AUTOPILOT=1`. Habilitar as variáveis não cria autorizações. O proprietário deve selecionar uma campanha sincronizada nos últimos 90 minutos, informar o limite na moeda da conta e confirmar a ação. Cada autorização permite uma única solicitação de pausa em até 30 dias.
3. O monitoramento aguarda uma sincronização posterior à autorização. Ele compara o gasto do dia no fuso da conta com o limite. Um gasto já realizado no dia pode disparar a pausa após a próxima sincronização. O intervalo de importação e o atraso da plataforma podem causar gasto adicional. Configure também os limites nativos no provedor.
4. A pausa global das missões ou da autonomia suspende as verificações automáticas. As campanhas continuam veiculando até serem pausadas no provedor. Para impedir uma futura execução, cancele a proteção enquanto estiver em monitoramento.
5. A execução revalida o proprietário, o módulo, a conexão e o destino. Uma confirmação incerta exige conferência na plataforma. A tentativa não é repetida automaticamente. Uma pausa aceita não causa retomada automática nem aumento de orçamento.

## Roteiro de homologação

Verifique primeiro o diagnóstico e a simulação sem escrita. Com credenciais de homologação e autorização explícita, confira a recusa de dados desatualizados, a suspensão global, o cancelamento e a validação dos limites. Em uma campanha de teste, acompanhe a coleta posterior à autorização. Verifique a solicitação de pausa no histórico e o estado final na plataforma. Confirme que um ciclo seguinte do monitor não repete a operação. Depois, desative as proteções de homologação e as permissões externas que não forem necessárias.
