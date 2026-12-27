# Fluxos de etiquetas

Em Configurações → Central de etiquetas, proprietários e administradores sem restrições podem criar, testar, ativar, editar, pausar ou excluir um fluxo. Conversões de marketing são exclusivas do proprietário. As regras simples continuam disponíveis.

- Eventos novos com contato identificado podem aplicar e remover etiquetas, criar uma tarefa com prazo e responsável, atribuir uma conversa recebida sem responsável ou mover uma negociação aberta para outra etapa aberta no mesmo funil. Não há envio de mensagens pelo motor.
- A simulação verifica o texto e as etiquetas informadas usando a mesma função do gatilho. Restrições reais de contato, conexão, etapa e permissões são reavaliadas pelo executor. Cada evento correspondente pode criar uma tarefa mesmo se a etiqueta já estiver aplicada.
- A aplicação ou remoção manual, por IA ou por classificação dinâmica pode iniciar fluxos. Fusão, exclusividade, expiração, regras simples e os próprios fluxos não iniciam novas cadeias. Etiquetas protegidas ou dinâmicas não podem ser destino.
- O registro pendente guarda identificadores, sem conteúdo da mensagem ou do formulário. A execução bloqueia a linha e confirma os efeitos na mesma transação que muda seu estado. A alteração da versão ou a pausa invalida pendências. Em movimentações, a guarda de execução participa da transação de moveLeadToStage. A tela mostra as 50 execuções mais recentes, incluindo motivos de descarte.
- Validar com Vitest em tests/unit/label-workflows.test.ts e psql com ON_ERROR_STOP em tests/e2e/label-workflows.sql somente em banco de teste vazio migrado até a 0227. Os cenários usam eventos simulados, sem conexão a provedores.
