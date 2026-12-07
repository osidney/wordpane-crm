# Plano

Ciclo completo por alterar a fila persistida. A migração 0118 acrescenta um identificador de conteúdo aos agendamentos e armazena o áudio pendente em uma tabela separada. A gravação e o agendamento são confirmados na mesma transação. Mudanças para estados finais eliminam a cópia de espera, enquanto a mídia efetivamente enviada usa o armazenamento habitual da conversa.

O popup reutiliza o gravador e o player do CRM. A API aceita multipart no mesmo domínio autenticado, aplica os limites de mídia e fixa o destinatário e a conexão. A fila existente despacha o áudio com o mesmo adaptador de envios imediatos.
