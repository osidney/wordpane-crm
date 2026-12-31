# Contratos da Agenda

- `GET /api/calendar/settings?include=notices` fornece preferências, disponibilidade de SMTP e etapas permitidas para gestão. `include=delivery` informa os canais disponíveis no atendimento.
- `PUT /api/calendar/settings` aceita alterações parciais em `meetingNotices` e os intervalos em `reminderMinutes`. Os destinos devem ser etapas abertas da própria empresa.
- `POST /api/agenda/chat` com ação `meet` e `POST /api/bookings` com tipo `session` aceitam `notifyCustomer` opcional em sessões autorizadas. `noticeQueued` indica solicitação de envio, sem garantir entrega.
- `GET /api/bookings/[id]/notices` retorna histórico filtrado e orientações. `GET /api/conversations/[id]/meeting` retorna o resumo da reunião do atendimento.
- `GET /api/agenda/presenca` exibe a ação vinculada à reserva, data e assinatura. Apenas o POST de mesma origem confirma presença, cancela ou solicita o novo horário.
- A API do bot mantém o contrato anterior.
