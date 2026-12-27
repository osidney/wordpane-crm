# Modelo de dados

A tabela `team_message` guarda um registro por mensagem com empresa, remetente, destinatário, identificador de reenvio, texto criptografado, data de envio e data opcional de leitura. O texto usa a chave da instalação e as rotinas de criptografia do CRM. O servidor descriptografa o texto para os participantes autorizados.

As duas chaves compostas para `member(organization_id, id)` mantêm os participantes na empresa. Uma restrição impede mensagens para si mesmo. Remover o vínculo de um dos participantes exclui as mensagens vinculadas por cascata. Um novo convite não recupera essas conversas. Uma alteração de permissão sem remoção preserva os dados.

A chave única por empresa, remetente, destinatário e identificador de reenvio evita duplicatas. O histórico tem índice por par de participantes e identificador decrescente. As mensagens sem leitura possuem índice parcial para os contadores.

## Grupos

A migração `0245_team_groups` adiciona quatro tabelas. O identificador da empresa faz parte das chaves compostas que vinculam participantes, mensagens e leituras.

- `team_group` guarda nome, data, identificador histórico do criador e UUID de tentativa por criador e empresa. O mesmo pedido pode ser repetido sem duplicar o grupo.
- `team_group_member` vincula o membro ao grupo da mesma empresa. A saída da empresa exclui esse vínculo por cascata, sem apagar o grupo.
- `team_group_message` exige que o remetente pertença ao grupo. O texto é criptografado com a chave da instalação. Há uma única mensagem por tentativa, grupo e remetente.
- `team_group_read` registra cada mensagem lida por participante. A confirmação usa o membro da sessão, sem permitir a indicação de outro leitor.

Excluir o vínculo de um membro da empresa também remove por cascata suas mensagens e confirmações. A revogação de permissão de acesso à Caixa preserva o vínculo e o histórico, mas bloqueia o acesso.
