# 240 — Configurações da Agenda

Em Configurações → Módulos → Agenda, a administração mantém um único rascunho ao passar por Disponibilidade, Reuniões, Confirmações e Equipe e funil. O atalho de lembretes continua em /settings/modules/calendar#lembretes.

- A disponibilidade combina os turnos da semana com o fuso, a duração, o intervalo, a antecedência mínima e os dias de abertura. É possível copiar turnos, fechar dias ou restaurar os horários ao reativar um dia na mesma edição.
- A prévia usa os bloqueios e reuniões da organização. Quando a sala é do Google, considera os eventos ocupados do calendário conectado. A simulação não reserva horários, não altera a oferta do agente e não envia mensagens.
- O operador pode escolher Google Meet, Zoom ou link fixo, inclusive sem link. Credenciais seguem nos endpoints próprios. A troca para uma nova sala externa requer conexão ativa. O salvamento das demais preferências não ativa uma sala pendente.
- Confirmações e lembretes mantêm os canais e limites do módulo. O e-mail depende de SMTP. A prévia de mensagem usa dados de exemplo. Equipe e funil respeita as permissões de operação do funil.
- Salvar envia somente os campos alterados. As alterações de etapas são validadas em conjunto. Um erro mantém o rascunho. Descartar restaura as preferências salvas e não desfaz operações de conexão já concluídas.

## Contrato interno

POST /api/calendar/availability/preview exige sessão autorizada para configurar a Agenda da organização e recebe exclusivamente weeklyHours, timezone, slotMinutes, bufferMinutes, minNoticeHours, maxDaysAhead e connector. Valida os limites do motor, intervalos e fuso. Retorna from, to e slots com início e fim em UTC, sem dados de eventos ou de clientes. A resposta não usa cache compartilhado. Falhas ao calcular os horários deixam a prévia temporariamente indisponível. Perfis de consulta usam GET /api/calendar/availability para os horários já salvos.

A atualização reutiliza os dados existentes da Agenda e não acrescenta tabelas nem variáveis de ambiente.
