# Dados e isolamento

A migração 0236 acrescenta a coluna opcional `crm_task_attachment.comment_id`. Para anexos existentes ou enviados diretamente à tarefa, o valor permanece nulo. A chave estrangeira composta por `task_id` e `comment_id` garante que o comentário pertence à mesma tarefa. Ao excluir o comentário, seus anexos são removidos em cascata.

A validação considera a sessão, a organização e a visibilidade da tarefa. O servidor define autor e identificadores. Metadados retornam sem o conteúdo binário e o download exige uma nova verificação de acesso. A criação idempotente usa também nomes e resumos SHA-256 dos arquivos no cálculo do identificador da solicitação.
