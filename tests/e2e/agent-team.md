# Central de agentes

1. Entre como proprietário em /agent. Crie a equipe inicial e edite um perfil. Aplique ao rascunho. Verifique que nenhuma alteração é publicada ao alternar guias.
2. Em Transferências, conecte dois agentes pelo toque ou arraste. Informe a intenção. Verifique também uma regra apontando para a equipe.
3. No Laboratório use o canal de teste. Selecione Lia e peça uma proposta. Confira Caio e ative a intervenção humana. A decisão passa à equipe. Confira em 390 e 1440 pixels.
4. Abra as telas originais de perfil e de personagens. Volte, descarte o rascunho e confira a revisão original.
5. Em ambiente isolado, publique somente em Observação e simule uma entrada. Confira a resposta no histórico e a ausência de saída. Compare versões, teste conflito de gravação e restaure a versão anterior.
6. No Copiloto, assuma a conversa antes de aprovar. A sugestão perde a validade. Em Automático, uma mensagem repetida deve produzir no máximo um envio. Somente humano não deve invocar o modelo.

## 6.10.1 · Conferência de preços no Laboratório

Use uma organização de teste com Propostas habilitado, o agente com Consultar catálogo e Histórico da conversa e uma regra elegível em Canal de teste. Cadastre Plano Aurora por R$ 300,00 e Plano 360 por R$ 600,00, com uma fonte documental contendo também um valor antigo. Simule as respostas do provedor sem conectar um canal de atendimento real.

1. Pergunte o preço do Plano Aurora. Simule “O Plano Aurora custa R$ 300,00. Posso enviar uma proposta?”. Confira o item em Fontes comerciais e os documentos em outra seção.
2. Continue a conversa com “Quanto custa mesmo?” e simule somente “R$ 300,00”. Confirme o vínculo com o item anterior. Reinicie a conversa e repita sem indicar o pacote. Agora o agente deve pedir esclarecimento, sem informar o preço ou executar ações.
3. Peça os dois valores e simule cada nome com o preço correto. Confira os dois itens. Inverta os preços e confirme que o CRM bloqueia a resposta e indica o motivo ao operador, sem divulgar o rascunho rejeitado.
4. Desative Consultar catálogo no rascunho e repita o primeiro teste. Confira a orientação sobre permissões e a ausência de validação pelo documento. Restaure o rascunho sem publicar.
5. Em uma conversa isolada para testes com proposta individual publicada, use uma proposta vencida e outra de um contato diferente como controles. Só a vigente do contato atual pode validar o valor personalizado. Nenhum teste deve enviar mensagem externa.

## 6.11.4 · Preços, continuidade e encaminhamento

Reutilize o catálogo de teste da seção anterior. No Plano Aurora, coloque “Fidelidade mínima de 6 meses” após o caractere 240 da descrição. Use o provedor simulado e o canal de teste.

1. Pergunte “Quanto custa o pacote Plano Aurora?” e simule “Plano Aurora custa R$ 300,00, com fidelidade de 6 meses. Podemos marcar uma conversa de 30 min?”. Confira a resposta em **Dados conferidos**.
2. Repita a pergunta e simule R$ 890,00 com uma ação de criar tarefa. Confira o aviso **Preço conferido no catálogo**, o valor de R$ 300,00 e a ausência de tarefa. No Copiloto, mude o preço antes de aprovar e confirme que a sugestão anterior perde a validade.
3. Em uma nova conversa automática, envie “Ainda não temos uma rotina para acompanhar os pedidos” e simule um rascunho com preço inválido. Confira o pedido de esclarecimento, a decisão registrada sem o rascunho e a continuidade ao enviar “Olá?”.
4. Confira que “Quero agendar com um atendente para amanhã” permite continuar o agendamento. Envie “Quero um atendente agora” e confirme a pausa por solicitação do cliente. Em outra conversa, pergunte o que consta em um contrato sem fonte e confirme a pausa para revisão documental.

## 6.11.9 · Preços em conversas de prospecção

Use uma empresa de teste com um agente que possa consultar o histórico e o catálogo. Cadastre Plano Aurora por R$ 300,00 e Plano Sol por R$ 450,00. Mantenha o envio e o provedor simulados.

1. Simule a apresentação dos dois planos no mesmo contato. Envie “Qual o valor?” sem repetir os nomes. Responda pelo provedor com uma linha por plano, identificando o nome e o preço. Confira a mesma comparação na conversa e no Laboratório.
2. Insira a pergunta automática antiga sobre o nome completo no histórico de saída. Retome com “E o valor?”. Confira que a entrada chega uma vez ao modelo e a pergunta automática não entra no contexto. Se o modelo repetir a frase antiga, a recuperação pode exibir os dois preços de tabela conferidos, sem criar tarefas.
3. Pergunte “Como funciona o atendimento?”. Confirme que a nova resposta chega sem repetir a pergunta anterior nem pausar a IA. Confira que o histórico original permanece intacto e que dois despachos da mesma entrada resultam em apenas um envio.
4. Inverta os valores, acrescente um desconto sem fonte ou use dois itens homônimos. Nenhum valor incorreto pode chegar ao contato. Retire a permissão de catálogo e confirme que a recuperação não reutiliza preços do histórico.

Os cenários automatizados estão em `tests/unit/agent-team-postgres.test.ts`, `tests/unit/agent-prospect-pricing.test.ts`, `tests/unit/agent-commercial-lab.test.ts` e `tests/unit/agent-commercial-check.test.ts`.
