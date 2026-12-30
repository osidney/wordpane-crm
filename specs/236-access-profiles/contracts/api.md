# Contratos de equipe

`GET /api/settings/access-profiles` retorna modelos, perfis da empresa, membros, convites vinculados, grupos, departamentos ativos, conexões e os 100 eventos recentes. Somente o proprietário.

`POST /api/settings/access-profiles` exige mesma origem e titularidade.

- `create` recebe name, description e policy.
- `edit` acrescenta id, version, memberIds e inviteIds. As listas devem corresponder ao impacto atual.
- `assign` recebe memberId, revision e assignment.

`assignment` contém profileId, profileVersion, groups e connections. Aceita departments e departmentRevision. Administrador exige confirmAdmin e, no cadastro, o convite por e-mail. `POST /api/settings/team` e `POST /api/settings/team/invitations` aceitam assignment e preservam o contrato de clientes anteriores. O aceite público não recebe permissões.

Em caso de conflito 409, recarregar e revisar. Acesso proibido retorna 403, perfil desconhecido 404 e vínculos inválidos 422. A alteração individual de uma pessoa vinculada exige confirmação do desligamento do perfil.
