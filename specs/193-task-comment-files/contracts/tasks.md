# Contrato interno de anexos

| Operação | Dados |
| --- | --- |
| `POST /api/tasks` | Cria a tarefa e grava os arquivos na mesma transação |
| `PATCH /api/tasks/:id` | Exige a revisão atual e anexa novos arquivos ao salvar a tarefa |
| `POST /api/tasks/:id/comments` | Cria o comentário, as menções e os anexos de forma atômica |
| `POST /api/tasks/:id/attachments` | Recebe somente campos `file`, retorna `attachment` com o primeiro e `attachments` com todos |
| `GET /api/tasks/:id` | Lista os metadados com `commentId` nulo ou identificador do comentário associado |
| `GET /api/tasks/:id/attachments` | Retorna somente os metadados dos arquivos da tarefa e de seus comentários, mediante a mesma autorização da ficha |
| `GET /api/tasks/:id/attachments/:fileId` | Retorna o binário para download mediante autorização |
| `DELETE /api/tasks/:id/attachments/:fileId` | Exclui o arquivo da tarefa e registra a remoção no histórico. Retorna 204, 403 para permissão insuficiente ou 404 para registro ausente ou inacessível. |

As consultas da ficha e da lista de anexos retornam `canRemove` por arquivo. A remoção exige acesso de escrita em Tarefas e vínculo com o envio, a criação ou a responsabilidade principal da tarefa. O servidor revalida essas condições dentro da transação e confere o par de identificadores. A remoção preserva o comentário, as menções e os demais arquivos.

As três primeiras operações continuam aceitando JSON sem arquivos. Para anexar, envie `multipart/form-data`, com um campo `payload` contendo o JSON original e um campo `file` por arquivo. No comentário, `body` pode ser uma string vazia quando houver anexo. Os campos `mentions` e `bodyHtml` continuam opcionais.

Cada envio aceita até cinco arquivos PDF, JPEG, PNG, WebP ou TXT em UTF-8. Limites de 5 MiB por arquivo e 8 MiB no total. A requisição admite 1 MiB adicional para os metadados e a delimitação do formulário. Os erros 413 e 422 indicam excesso de limite e conteúdo inválido. O servidor rejeita o lote inteiro se algum arquivo falhar. As rotas existentes mantêm a verificação de origem, sessão, módulo e visibilidade por organização.
