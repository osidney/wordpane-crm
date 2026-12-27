# CRM 5.1.1

Usar a instalação local de demonstração com a migração 0236. Para anexos, seguir também o [roteiro de comentários](us-task-comment-files.md).

## Tarefas

1. Exibir uma tarefa sem prazo na lista Desenvolvimento CRM. Combinar as etiquetas Desenvolvimento (verde) e Bug (vermelha) com uma etiqueta da Central.
2. Conferir a sequência lista, etiquetas e responsável em Lista, Kanban e Matriz. Remover a lista e as etiquetas separadamente e verificar que não ficam espaços vazios.
3. Alternar claro e escuro. Conferir que o nome inteiro fica sobre um fundo colorido e que a pasta mantém o ícone próprio. Testar nome longo em tela estreita.

## Caixa de entrada

1. Simular uma conversa com mil mensagens alternadas e 120 entradas pendentes. Ao abrir, o divisor deve aparecer antes da primeira entrada pendente, mesmo se o contador já tiver sido zerado depois do carregamento.
2. Entrar em uma conversa lida de mil mensagens. A última fica visível. Ampliar uma mídia depois do carregamento e conferir o fim da conversa. Rolar para o histórico e conferir que a posição fica sob controle do usuário.
3. Buscar uma mensagem antiga. Ao ir para o resultado, conferir o destaque e a posição, mesmo com notas ou eventos carregados depois.
4. Atrasar uma resposta da conversa A, entrar na B e aguardar. Verificar que o histórico de A não substitui o de B. Atrasar ou falhar o carregamento e conferir que a conversa abandonada não foi marcada como lida.
5. Repetir com conversa curta, sem pendências, com uma pendência e com respostas da IA intercaladas.

## Meu perfil

1. Abrir Meu perfil no desktop e em tela estreita. Conferir identidade, função, mês de cadastro e ausência de rolagem horizontal, inclusive no tema escuro.
2. Abrir os três diálogos separadamente e cancelar por Esc. Conferir o retorno do foco. Tentar nome em branco, foto inválida e confirmação de senha diferente. Os erros devem ficar visíveis sem alterar o cadastro.
3. Alternar o tema e conferir o ícone do menu e a persistência após recarregar. Confirmar que fonte e densidade foram preservadas.
4. Com respostas simuladas, mudar uma preferência de notificação, conferir o estado de salvamento e verificar a ativação e a desativação locais com `scripts/local/testar-pwa.mjs`. Sem acesso a um módulo, o respectivo assunto deve ficar ausente.
