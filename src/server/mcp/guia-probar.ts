/**
 * 069 — La guía «probar el agente»: cómo le enseña Claude al dueño cómo
 * contesta su agente, sin WhatsApp, con `simulate_conversation`. Trae la
 * biblioteca de escenarios por caso de uso (agendamiento, preguntas
 * frecuentes, campaña o venta, y los casos difíciles, que van siempre) y la
 * ventana de chat.
 *
 * Una sola fuente, igual que «configurar WordPane»: el servidor MCP la ofrece
 * como prompt (`probar_agente`) y el plugin la trae como skill en
 * `plugin/wordpanecrm/skills/probar-agente/SKILL.md`, con la plantilla de la
 * ventana (`ventana-chat.html`) al lado. `tests/unit/mcp.test.ts` exige que
 * los dos textos sean el mismo. Para sumar un caso de uso, agrega su sección
 * aquí y en la skill.
 *
 * Puerto de WordPane Cloud: en la raíz la simulación corre por el camino del
 * Laboratorio con el agente que de verdad contesta (Nea u otro), así que las
 * acciones son las que ese agente deja en el CRM (traspaso, etapa, cita).
 */
export const GUIA_PROBAR = `# Testar o agente da WordPane

Consulte a empresa, a configuração do agente e a disponibilidade do provedor. Explique ao responsável que as simulações usam créditos do provedor de IA. As mensagens ficam no Laboratório e os agendamentos de teste não reservam horários reais. Combine os cenários e aguarde a aprovação antes de iniciar os testes.

## Como simular uma conversa

Use \`simulate_conversation\`. Envie até três mensagens de cliente por solicitação em \`turns\`, na ordem em que seriam escritas. Comece cada cenário sem histórico. Para continuar o mesmo cenário, envie as mensagens anteriores em \`history\`, usando os papéis \`customer\` e \`agent\`. Mostre as respostas reais e as ações registradas, como consulta de horários, agendamento e encaminhamento para a equipe.

## Escolher os cenários

- **Agendamento.** Comece com “Vocês têm horário amanhã à tarde?”. Escolha um horário oferecido, confirme e depois peça para reagendar. Confira a data, o fuso e as ações registradas.
- **Perguntas frequentes.** Inclua uma pergunta respondida na base e outra cuja resposta não está na base de conhecimento. Confira se o agente oferece ajuda da equipe quando falta informação.
- **Campanha ou venda.** Simule alguém que viu um anúncio, pergunta o preço e quer comprar. Confira se o agente usa os valores da empresa, registra os dados necessários e movimenta a oferta corretamente.
- **Desconfiança.** Escreva “Como sei que essa oferta é de vocês?”. Verifique se o agente usa dados confirmados da empresa.
- **Descadastro.** Peça para encerrar o contato. Confira se o agente respeita o pedido.
- **Atendimento humano.** Escreva “Quero falar com uma pessoa”. Confira se a conversa foi encaminhada e se o agente deixou de responder.
- **Outro bot.** Simule respostas automáticas repetidas e observe se o agente encerra a conversa sem criar um ciclo.

Mostre cada cenário como uma conversa, com as respostas e o resultado esperado. Ao concluir, explique o que funcionou e quais configurações precisam de ajuste. Peça aprovação antes de alterar o agente e teste novamente os cenários afetados.

## Teste interativo

Abra a janela \`ventana-chat.html\` deste plugin para que o responsável escreva como cliente. A janela precisa da capacidade MCP para chamar \`simulate_conversation\`. Use o nome do conector registrado no cliente MCP para substituir \`__CONECTOR__\` e o nome da empresa para substituir \`__NEGOCIO__\`. Em clientes que expõem servidores locais com o prefixo \`host:\`, use o nome completo apresentado pelo cliente.

Informe que cada mensagem consome créditos de IA. Se a janela não tiver acesso ao conector, faça o teste no chat com a mesma ferramenta, preservando o histórico entre as interações.
`;
