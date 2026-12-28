# Interfaces

A consulta de contatos aceita o parâmetro deals=1 e o identificador leadId para selecionar uma negociação do contato. Sem permissão comercial não retorna a lista. A rota de criação de cartões valida o contato, o funil e uma etapa aberta da mesma empresa e recebe dealRequestId para reenvios.

O campo leadId identifica o cartão nos rascunhos e no contexto comercial do atendimento. A ficha em /contatos/servicos usa contato, negocio e aba na consulta. Ações do servidor revalidam usuário, empresa, permissões e estágio atual antes de salvar. Vínculos antigos não são resolvidos pela ordem da lista.
