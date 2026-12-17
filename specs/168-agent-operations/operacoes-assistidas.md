# Operações assistidas por módulo

O proprietário escolhe os módulos de consulta em Agentes de IA → Editar agente → Permissões. Cada módulo ativo e marcado oferece uma segunda autorização, independente, para operações com confirmação da equipe. A cópia de agentes e equipes não transfere essas autorizações. Publicar o rascunho da equipe continua necessário para aplicar alterações.

O atendente abre “Ações nos módulos consultados” na sugestão pendente da caixa de entrada. O CRM consulta novamente os registros do contato usando as permissões do atendente. Mostra ações permitidas, conforme os estados atuais. Sem acesso de operação, mantém a consulta. Clínicas, Estéticas e Advocacia exigem Copiloto. Para uso rotineiro com revisão, configure o canal em Copiloto.

| Módulo | Operação disponível |
|---|---|
| Clínicas e Barbearias | Confirmar um atendimento agendado |
| Estéticas | Criar tarefa de retorno com data, ligada ao contato do pacote ou atendimento |
| Agências | Criar projeto para a conta com entrega prevista |
| Projetos | Incluir etapa com prazo |
| Pet shops | Registrar chegada, iniciar serviço, marcar pronto para retirada ou criar lembrete após retirada |
| Advocacia | Registrar nota interna sem publicação no portal |
| Cardápio e Pedidos | Iniciar preparo ou marcar pronto, exceto iFood |
| Agro | Salvar rascunho de cotação de um item em Propostas, vinculado à propriedade, com valor, validade e vencimento. O rascunho utiliza Pix e pode ser editado antes da publicação |

O CRM não movimenta pagamentos, não fornece ao modelo acesso de escrita e não publica cotações. A aprovação é uma decisão alternativa ao envio da resposta ou aplicação de outro plano no mesmo turno. A operação encerra a sugestão, registra o responsável e identifica o módulo e o registro. Nenhuma mensagem é enviada ao contato.

A rota interna /api/inbox/agent-business lista as operações por turno e conversa. O identificador da opção utiliza o estado do registro retornado pelo servidor. O POST exige confirmação explícita e rejeita campos extras. Verifica novamente o acesso, a revisão, a mensagem mais recente, o módulo, o contato e o estado do registro após adquirir o bloqueio usado pelas demais decisões. Em resultado incerto, não há repetição automática. A equipe deve verificar o módulo.
