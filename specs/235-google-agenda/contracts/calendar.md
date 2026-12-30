# Configuração de visibilidade

O GET de `/api/calendar/settings` e de `/api/v1/calendar/settings` inclui
`settings.googleVisibility`. O PUT aceita esse campo opcional com os valores
`busy`, `public` e `hidden`. A omissão mantém o valor anterior. A alteração
exige administrador com permissão de configuração e escopo irrestrito.
O CRM retorna 422 para valores inválidos e 403 sem permissão.

As respostas de disponibilidade e as ferramentas dos agentes de agendamento
continuam retornando horários disponíveis, sem dados dos eventos externos.
