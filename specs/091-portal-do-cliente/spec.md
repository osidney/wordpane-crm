# Portal do cliente

O módulo permite que clientes consultem seus próprios registros e conversem com a equipe. O operador ativa o módulo em Configurações → Módulos. A instalação começa com o portal desligado.

## Comportamento

- Gestores do CRM vinculam um e-mail autorizado a um contato ativo. O login por código SMTP cria uma sessão independente do painel interno.
- O perfil Gestor do cadastro pode atualizar endereços, e-mail cadastral e gerir convites de Suporte e Financeiro. Os perfis limitados visualizam somente suas respectivas guias.
- Solicitações têm situação, mensagens e anexos. A equipe responde em Atendimento do portal, pode criar uma tarefa interna e avisa os autorizados por e-mail. Mensagens e comentários de tarefas internas seguem privados.
- Financeiro usa cobranças de produção e assinaturas vinculadas ao contato. Propostas publicadas usam os links existentes para visualização, PDF e aceite. A seção Serviços e as consultas do ClientFence aparecem quando há vínculo.
- Administradores podem desativar o módulo sem apagar solicitações. A desativação invalida sessões e códigos.

## Dados e autorização

A migração 0108 cria as tabelas de autorização, códigos, sessões, solicitações e mensagens. Consultas do cliente exigem organização e contato. O código dura dez minutos, permite cinco tentativas por emissão e só pode ser usado uma vez. A sessão usa um cookie independente do CRM. As rotas da equipe respeitam as permissões do CRM e a visibilidade da Caixa de entrada.

## Critérios de aceite

Exercitar a ativação, convite, login, abertura de solicitação com anexo, resposta da equipe, notificação, criação de tarefa, filtragem dos registros financeiros e de propostas, separação entre clientes, revogação e desativação. Conferir desktop e celular.
