# Verificação dos fluxos

1. Em conta local, aplique a equipe inicial ao rascunho. Insira uma regra humana para prioridade alta e mova-a ao início pelo arraste e pelo teclado. Confira a ordem no Laboratório com prioridade alta e sem prioridade. Compare também um canal humano e um automático.
2. Importe um documento fictício no perfil. Confira a prévia com termo existente e inexistente. Verifique o conteúdo após reabrir o rascunho.
3. Em Comparação A/B, cancele a confirmação e verifique que não houve chamadas. Com modelo simulado, execute dois casos, confirme quatro solicitações e altere a nota para verificar a invalidação. Exporte e importe o roteiro.
4. Em Resultados, use dados simulados para revisar um lote, interromper e filtrar por risco. Exporte os valores em CSV. Abra Prioridades comerciais e confira a conversa vinculada. Um perfil sem acesso deve receber 403 na API.
5. Repita no celular e no desktop, descarte o rascunho e verifique a revisão original. Não use credenciais reais de canais ou envie mensagens.

6. Deixe uma regra geral de triagem para todos os dias antes da regra humana de prioridade alta. Confira o aviso de cobertura e o número de regras para revisar. Mova a exceção para cima e confira que ambos desaparecem. Pause a regra geral e confira que o aviso também desaparece. Verifique o conflito em horário noturno, dias sem sobreposição e canais diferentes.

## Ramificações e esperas da versão 1.8.1

1. Em uma equipe de teste, autorize Programar follow-up no primeiro perfil. Adicione uma regra com ramificações. Em Testar, selecione Alta e depois Média. A primeira escolha deve encaminhar para a equipe humana e a segunda ao agente. Confira o destino no Laboratório com a regra no início.
2. Duplique uma condição e confira se o editor impede aplicar blocos soltos. Vincule o novo bloco a uma saída e gere uma referência circular. Corrija o ciclo, remova a duplicação e reconecte a saída original. Verifique as mensagens também em tela estreita.
3. No destino do agente, restrinja as ferramentas e marque Programar retorno. Uma espera sem texto não pode ser aplicada. Informe 60 minutos e um texto fictício. Reabra o rascunho, confira o prazo, descarte e verifique que a revisão publicada não mudou.
4. Em ambiente isolado e com transporte simulado, gere um turno automático com espera. Reinicie o serviço, simule o vencimento e valide uma única revisão pendente. Não deve haver mensagem de saída gerada pelo temporizador. Repita com resposta do cliente, intervenção humana, troca de versão, nova etapa, perfil pausado e perda de permissão.
5. Em Resultados → Retornos do fluxo, abra o caminho registrado. Confira o acesso à conversa e a confirmação de cancelamento. Em outra revisão, conclua simultaneamente em duas sessões. Apenas uma alteração deve ser aceita, com operador e horário. Restaure a versão anterior. Retornos antigos não devem reaparecer.

## Ações, documentos e histórico da versão 1.8.2

1. Rode `node scripts/agent-pilot.mjs` com Docker disponível. Confira a preservação das revisões, uma única retomada após reiniciar o processo e ausência de mensagens de saída no vencimento.
2. Em uma equipe de teste, habilite Criar tarefa e Sugerir PDF com aprovação humana. Crie um destino para o agente. Selecione Criar tarefa, informe título e resposta. Desative a ferramenta no bloco e confirme o bloqueio. Restaure a permissão e reabra o rascunho. Confira o título no Laboratório.
3. Selecione Resposta fixa e anexe um PDF curto. Tente escolher uma espera no mesmo destino. A configuração incompatível deve impedir aplicar o rascunho. Desative a espera e confira a prévia. Verifique em tela móvel e desktop. Descartar a alteração não muda a revisão publicada.
4. Com canal de teste do WhatsApp e envio simulado, confirme que o anexo aguarda aprovação, inclusive em modo automático. Confira o download, a legenda, a opção de responder apenas em texto e a recusa de um segundo envio. Remova acesso à conversa antes da aprovação e confirme a recusa. Um destino de outro canal não pode enviar o PDF.
5. Em Decisões recentes, reavalie um bloco visitado depois de mudar a prioridade da negociação. Confira resultado, duração e ausência de envio. Em sequência com falha antes de iniciar a ação, tente devolver à revisão em duas sessões. Uma devolução deve ser aceita. Se qualquer passo já começou ou a entrega tem estado incerto, a repetição deve continuar bloqueada.

## 1.9.0 · Laboratório

1. Em uma equipe de teste com canal automático, tentar publicar e verificar o redirecionamento para Cenários críticos. Incluir uma proposta com destino humano quando uma regra a envia para vendas. Confirmar a falha, corrigir o caso e testar novamente. Alterar o rascunho e conferir que precisa repetir a aprovação.
2. Simular triagem, vendas e atendimento humano. Cancelar a confirmação de consumo e verificar zero chamadas ao modelo. Com provedor de teste autorizado, confirmar e conferir contexto, modelo, ações e parada sem envio.
3. Comparar dois perfis, recarregar a página, recuperar o conjunto, comparar uma segunda revisão e excluir a execução de teste.
4. Sinalizar uma dúvida e revisar uma correção no piloto isolado. Verificar máscaras, repetições e ausência em outra organização. Aprovar, recuperar o rascunho, reverter e conferir a trilha. Rejeitar outra sugestão sem mudar a revisão publicada.

## 1.10.0 · Supervisor

1. Acessar como proprietário, abrir Supervisor por teclado e comparar o relatório diário e os sete dias até a data selecionada. Verificar filtros, tela estreita, tema escuro e ausência de rolagem horizontal.
2. Com provedor simulado e equipe publicada em ambiente isolado, selecionar um único perfil e canal automático, amostragem de 100%, gasto diário para duas tentativas e pausa de risco alto. Confirmar que outras conversas, agentes e empresas ficam fora da amostra.
3. Editar a resposta antes de enviar ao simulador. Conferir que o avaliador recebe sugestão e texto efetivo separados. Repetir o evento, interromper o processo e validar que o parecer e o alerta não se duplicam.
4. Em duas sessões, conferir visibilidade e dispensar o alerta. O envio automático continua suspenso até resolução justificada. Confirmar que outras pausas não são removidas. Sugerir aprendizado e conferir um único registro na fila, sem publicação.
5. Simular falha do avaliador e conferir recuo e reserva de gasto. Restaurar o backup local em banco descartável e verificar a retomada.

## 1.11.0 · Comercial

- No desktop e celular, abrir Comercial por teclado, pesquisar uma oportunidade, conferir temperatura e amostra, revisar uma objeção e abrir a conversa correta.
- No ambiente isolado, confirmar a revisão concorrente, a separação de organizações, o erro histórico por etapa e a ausência da taxa sem amostra.
- Exercitar a interrupção de uma sequência com resposta, mudança de etapa e atendimento humano. Conferir que o mesmo evento não cria duas sequências.
- Conferir prévia de reativação e retirar consentimento antes do envio simulado. Confirmar exclusão. Conferir o intervalo de campanhas em outros canais.
- Testar proposta com dois produtos, desconto excepcional, troca de preço e recusa da venda complementar sem envio.

## 1.12.0 · Conhecimento

1. Como proprietário, importe um PDF misto e revise a página digitalizada antes de publicar para o departamento de suporte.
2. Pesquise uma paráfrase no perfil autorizado e em outro departamento. Desative a fonte e repita a busca após aquecer o índice. A prévia e o histórico devem respeitar a revogação.
3. Em uma página de teste, altere um parágrafo e atualize. Confira diferenças, rejeição, aprovação e histórico. Simule falha e confira a preservação da versão ativa.
4. No Laboratório, pergunte sobre o manual, abra o trecho citado e compare com a resposta. Repita com uma pergunta sem evidência. Verifique a indicação de revisão humana.
5. Contraponha um preço antigo do manual ao preço atual do catálogo. Confirme que o antigo não é enviado. Altere o preço durante a revisão de uma sugestão e confirme o bloqueio.

## 1.13.0 · Custos e retorno

1. No CRM de teste, abra Custos como proprietário. Confira mês e fuso, ajuste limites e selecione faixas e destinatários. Confira a rejeição de uma edição desatualizada.
2. Com limite de R$ 10, dispare duas reservas concorrentes de R$ 6. Confira uma aprovação e um bloqueio. Concilie a primeira e confira o novo saldo. Repita para conta e agente.
3. Verifique os avisos no CRM em 79%, 80% e 100% com duas leituras por pessoa. Dispensar um alerta deve afetar apenas quem o dispensou.
4. Simule duas respostas de agentes diferentes ao mesmo contato antes de um ganho. Confira a atribuição única antes de filtrar, compare o extrato com o CSV e valide a ausência de retorno percentual com preço pendente.
5. Em conta de teste, confira voz, transcrição, geração, supervisor e testes com as cobranças externas. Registre divergências antes de homologar.

## Regressão da 1.13.1

1. Cadastre produtos com preços e prazos distintos. Combine o preço de um com o prazo de outro e confira o encaminhamento para revisão.
2. Altere a fonte entre sugestão e confirmação. Confira que a ação antiga não é executada.
3. Em ambiente de teste, tente confirmar duas vezes a mesma reserva, depois altere o horário ou o identificador da cobrança. Confira que só a primeira confirmação válida produz efeito.
4. Envie a sugestão depois do fechamento da venda. Confira em Resultados e Custos que o ganho não foi atribuído a esse envio.
5. Interrompa uma operação simulada. Confira o bloqueio antes de uma hora e a conciliação única pelo proprietário depois desse prazo.
