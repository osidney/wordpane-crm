# Modelo de dados

A migração 0264 cria `calendar_settings.meeting_notices` e a tabela `meeting_notice`. Uma linha por organização, reserva, versão, evento, canal e antecedência impede que um processo repita a tentativa de outro.

A reserva guarda a origem, os limites aplicáveis, o estado de preparação da reunião, o instante do reagendamento, a versão e um sinal transitório para a resposta na conversa. Uma alteração de horário invalida avisos pendentes. O gatilho apenas registra trabalho, sem chamadas externas.

A entrega passa de pendente para em envio e termina em enviada, ignorada, recusada ou incerta. O estado enviado significa aceite pelo provedor. Não registra leitura. Depois de uma tentativa incerta, a equipe deve conferir o canal. Endereços, assinaturas, links e mensagens dos provedores ficam fora do histórico de avisos.

As configurações novas preservam os horários de lembretes existentes. A solicitação de endereço, os lembretes por e-mail e o avanço por comparecimento dependem de ativação.
