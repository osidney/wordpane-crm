# Jornadas do Laboratório

Use um ambiente local e uma organização de teste com proprietário, sem agentes publicados. Execute em desktop e em celular de 390 px.

1. Em Agentes, escolha Usar equipe inicial, mantenha o rascunho e entre no Laboratório. Abra Jornadas de atendimento. O formulário deve caber sem rolagem horizontal.
2. Mantenha Compradora indecisa, Canal de teste e 10h. Selecione como destinos esperados Lia, Caio e Equipe humana. Simule. Confira três acertos e a transferência apresentada na segunda mensagem.
3. Troque o segundo destino por Nina. A avaliação anterior deve sumir. Simule. Confira uma divergência com o nome esperado e o agente selecionado pelas regras.
4. Exporte o roteiro JSON, troque o roteiro inicial, importe o arquivo e simule novamente. A divergência deve permanecer. Um arquivo inválido deve exibir erro e manter o roteiro anterior.
5. Selecione uma conexão em modo Somente humano. A primeira mensagem deve ir à equipe e as seguintes ficar como não testadas. Selecione novamente Canal de teste. Altere a primeira mensagem para “quero um atendente” e confira a mesma interrupção.
6. Em Canais e regras, crie em rascunho uma regra para Nina com a intenção “proposta” e a mesma prioridade da regra comercial de Caio, com o mesmo horário e escopo. Volte ao Laboratório e execute o roteiro inicial. Na segunda etapa, confira o alerta de empate com os dois nomes.
7. Confira que nenhum passo de edição ou simulação da jornada fez requisições de geração, publicação, cobrança, agendamento ou envio de mensagem. Descarte o rascunho e confira a versão original da equipe.
