# Jornadas do Laboratório

Use um ambiente local e uma organização de teste com proprietário, sem agentes publicados. Execute em desktop e em celular de 390 px.

1. Em Agentes, escolha Usar equipe inicial, mantenha o rascunho e entre no Laboratório. Abra Jornadas de atendimento. O formulário deve caber sem rolagem horizontal.
2. Mantenha Compradora indecisa, Canal de teste e 10h. Selecione como destinos esperados Lia, Caio e Equipe humana. Simule. Confira três acertos e a transferência apresentada na segunda mensagem.
3. Troque o segundo destino por Nina. A avaliação anterior deve sumir. Simule. Confira uma divergência com o nome esperado e o agente selecionado pelas regras.
4. Exporte o roteiro JSON, troque o roteiro inicial, importe o arquivo e simule novamente. A divergência deve permanecer. Um arquivo inválido deve exibir erro e manter o roteiro anterior.
5. Selecione uma conexão em modo Somente humano. A primeira mensagem deve ir à equipe e as seguintes ficar como não testadas. Selecione novamente Canal de teste. Altere a primeira mensagem para “quero um atendente” e confira a mesma interrupção.
6. Em Canais e regras, crie em rascunho uma regra para Nina com a intenção “proposta” e a mesma prioridade da regra comercial de Caio, com o mesmo horário e escopo. Volte ao Laboratório e execute o roteiro inicial. Na segunda etapa, confira o alerta de empate com os dois nomes.
7. Confira que nenhum passo de edição ou simulação da jornada fez requisições de geração, publicação, cobrança, agendamento ou envio de mensagem. Descarte o rascunho e confira a versão original da equipe.

## Revisão da Central de Agentes

- No menu padrão e no personalizado com a antiga entrada /lab, verifique que Agente continua acessível e Laboratório aparece apenas dentro da central. Abra /lab diretamente como proprietário e confirme a aba selecionada.
- Em Perfil geral, verifique um interruptor de 44 × 24 px, com a mesma forma das ferramentas. O encaminhamento obrigatório tem indicação “Sempre ativo”.
- Com o rascunho inicial, abra Editar e percorra as cinco abas em 390 e 1440 px. Verifique que o topo das abas e o rodapé permanecem estáveis, o painel interno rola e o nome do arquivo escolhido não expande o formulário.
- Em canal de teste, simule Compradora indecisa sem expectativas. Compare os destinos com o roteiro acima e confirme zero etapas validadas. Depois selecione Lia, Caio e Equipe humana e confirme três acertos.
- No rascunho desativado, configure uma conexão em Automático e execute os cenários críticos. O motivo deve indicar o pedido de atendimento humano e a simulação não deve emitir aprovação. Descarte o rascunho.
- No A/B, confirme que os casos processados e as avaliações com nota são contados separadamente. Uma transferência determinada por regra pode concluir um caso sem chamar o modelo. Não use a nota como homologação externa.
- Sem versões, confira o aviso no Histórico. Com duas identidades antigas, verifique a distinção por nome ou identificador. Com 18 operações sem preço, confira o aviso de total incompleto e a ausência de custo final zero.
