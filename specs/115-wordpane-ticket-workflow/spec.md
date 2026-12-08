# Área de clientes da WordPane

A área vinculada do contato mantém consultas de serviços, faturas em aberto e tickets, com busca, filtros aplicáveis e paginação. A equipe pode adicionar dados selecionados à resposta. O link de um ticket autenticado aponta para o portal configurado.

Em uma mensagem recebida, a equipe pode abrir um ticket com título e descrição revisados. O CRM verifica o vínculo com o cliente, a organização, a mensagem da conversa e a permissão de operação. Cada mensagem só gera um ticket por conexão. A abertura usa a API do portal, que fica responsável pelo aviso ao cliente. Após a abertura, a equipe pode inserir o link na resposta.

A criação automática fica desativada até ser habilitada em Módulos com um departamento e prazo de 5 a 10.080 minutos. Considera mensagens recebidas após a habilitação, em conversas de WhatsApp abertas e com cliente vinculado. Conta o tempo desde a última mensagem recebida. Uma resposta posterior cancela a elegibilidade. As perguntas de confirmação da IA têm configuração própria.
