# Ramificações e retornos dos agentes

Versão local 1.8.1. Aplique a migração 0153 antes de iniciar a nova aplicação. As versões anteriores de configuração continuam válidas. Restaurar uma equipe cria uma nova revisão, sem reabrir esperas da revisão substituída.

## Configuração

1. Em Agentes → Canais e regras, abra uma regra e selecione **Adicionar ramificações**. Para preservar um atendimento exclusivamente humano, mantenha o modo da conexão em Somente humano.
2. Defina o bloco de entrada e as condições. Uma condição tem duas saídas distintas, Sim e Não. A regra externa delimita a conexão e o horário. O agente de entrada precisa estar disponível. Para um destino com regras próprias, ao menos uma delas deve permitir o contexto. Pedidos explícitos de atendimento humano têm precedência.
3. Selecione destinos de agente ou equipe humana. Para restringir ações, abra **Ferramentas do bloco**. Sem restrição, o bloco herda o perfil. Uma seleção vazia mantém apenas a resposta textual e as permissões de leitura do perfil. O destino não libera ferramentas ausentes no perfil. A seleção permite que o modelo proponha ou execute ações conforme as regras existentes, sem obrigar sua execução.
4. Para um destino com follow-up autorizado, marque **Programar retorno**, informe de 1 a 43.200 minutos e um texto de até 500 caracteres. Uma hora corresponde a 60 minutos, um dia a 1.440. A espera começa após a resposta automática enviada. Uma intervenção humana, uma confirmação pendente ou um follow-up já criado no turno impedem a criação de outro retorno.
5. Use **Testar** para testar a ramificação isolada. Confira a regra inteira em **Laboratório** com canal, data, prioridade e agente anterior. Aplique ao rascunho e revise antes de publicar. O editor e o servidor validam até 20 blocos, referências, ciclos e saídas. Um bloco duplicado precisa ser conectado ou removido.

## Operação

Em **Resultados** ou **Histórico**, confira **Retornos do fluxo**. A fila separa retornos para revisar, em espera, concluídos e cancelados. A equipe pode abrir a conversa para responder, concluir a revisão ou confirmar o cancelamento. Nenhum desses controles envia uma mensagem. O prazo é uma referência para a próxima revisão assíncrona. Atualize a fila para consultar o estado mais recente.

O banco registra um retorno por organização e turno. O trabalhador consulta a fila em lotes de até 50. A revisão publicada, a permissão do responsável pela publicação, o canal, a disponibilidade e o atendimento são verificados novamente. Uma nova mensagem, transferência humana, pausa, troca de etapa ou revisão da equipe pode cancelar o retorno. Após interrupção, os registros persistem e voltam à seleção pelo trabalhador. A transição para revisão é condicional para impedir duplicidade. Falhas de consulta podem ser reavaliadas sem repetir o envio.

**Decisões recentes** mostra o caminho dos turnos com ramificações. O histórico guarda a revisão, as condições percorridas e o destino do turno. O registro não é um log de tempos por bloco. Uma falha externa de envio exige conferir o provedor antes de qualquer nova ação. Não há reenvio cego. O editor não anexa nem envia documentos diretamente de um bloco.

## Piloto

Antes de publicar, testar em instalação isolada com conta de teste, monitorar a migração e registrar a revisão anterior. Validar a decisão nas duas saídas e o cancelamento no vencimento. Se houver divergência, desligar o atendimento automático na conexão, revisar a fila e restaurar o perfil anterior. Não iniciar distribuição nas outras instalações até confirmar o resultado do piloto.
