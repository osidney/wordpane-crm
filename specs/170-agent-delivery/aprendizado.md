# Aprendizado supervisionado no Laboratório

O proprietário revisa sugestões em Agentes de IA → Laboratório → Aprendizado. A origem é a caixa de entrada ou o supervisor. A orientação atua apenas no rascunho. O modelo não é retreinado e a versão em atendimento permanece intacta até a publicação feita pelo proprietário.

## Teste

Conferir a pergunta e as referências antes de usar o provedor. Cada exemplo gera duas simulações do mesmo perfil e uma avaliação. O primeiro exemplo usa a pergunta registrada. Para a regressão são selecionadas até duas aprovações recentes do mesmo agente, desde que a orientação ainda conste nas instruções e a pergunta seja distinta. A simulação usa o conhecimento permitido, sem histórico vivo, execução de ações ou disparo de mensagens. Pode consumir créditos. A avaliação é uma estimativa.

Cada nota nova precisa alcançar o mínimo positivo do perfil, ou 70 quando ausente, sem ficar abaixo da anterior. O registro é cifrado em agent_learning_run. O painel conta as sugestões por situação em todas as páginas do agente selecionado e considera a última execução concluída de cada sugestão. Falha de geração ou avaliação não produz aprovação.

## Revisão e retorno

Aprovar exige justificativa e comparação válida por até 24 horas para o mesmo perfil, organização, sugestão, revisão e orientação. Repetir uma comparação substitui a anterior para validação. O proprietário pode optar pela revisão manual explícita apenas quando ainda não existe comparação gravada, inclusive em mensagens sem pergunta textual. Uma regressão registrada impede o uso dessa alternativa. Rejeitar mantém as instruções. A reversão retira o bloco correspondente do rascunho, preservando as demais regras. A fila permite recuperar no rascunho uma orientação aprovada. Se a central já estava publicada, revisar e publicar o rascunho para que a reversão entre em vigor.

## Atualização

Aplicar a migração 0168. A FK composta vincula execuções à sugestão da mesma organização e a remoção da sugestão elimina seus testes. Conteúdo e avaliações ficam cifrados com a chave existente. Os registros anteriores permanecem visíveis sem comparação associada.
