# Modelo de dados

A tabela `team_message` guarda um registro por mensagem com empresa, remetente, destinatário, identificador de reenvio, texto criptografado, data de envio e data opcional de leitura. O texto usa a chave da instalação e as rotinas de criptografia do CRM. O servidor descriptografa o texto para os participantes autorizados.

As duas chaves compostas para `member(organization_id, id)` mantêm os participantes na empresa. Uma restrição impede mensagens para si mesmo. Remover o vínculo de um dos participantes exclui as mensagens vinculadas por cascata. Um novo convite não recupera essas conversas. Uma alteração de permissão sem remoção preserva os dados.

A chave única por empresa, remetente, destinatário e identificador de reenvio evita duplicatas. O histórico tem índice por par de participantes e identificador decrescente. As mensagens sem leitura possuem índice parcial para os contadores.
