# Dados de acesso

- `crm_access_profile` guarda nome único por empresa, descrição, política e versão. Os seis modelos do sistema têm IDs estáveis em código. Uma cópia gera um UUID próprio.
- `member.crm_profile_id` nulo mantém a política individual existente. `crm_policy` continua sendo a política utilizada na autorização. O papel administrativo nativo usa política nula. A revisão do membro muda junto com papel, grupos, conexões e política.
- `team_invite_link.crm_assignment` guarda a escolha do proprietário. O aceite consulta a versão atual, valida os vínculos e cria a conta na mesma transação. Convites por e-mail permanecem membros pendentes até a ativação.
- A lista de departamentos mantém sua própria revisão. Os grupos, departamentos e acessos a conexões pertencem à pessoa, não ao perfil.
- `crm_settings_activity.access_event` identifica o histórico de acesso, sem armazenar senha ou token de convite.
