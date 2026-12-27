# Dados do atendimento

A migração `0246_platform_support` guarda em `platform_support_destination` apenas o identificador da instalação, a origem, o identificador de autorização, a referência ao titular, um resumo da sua identidade e a data de emissão. A remoção do titular ou da organização apaga o vínculo local. Uma nova ativação precisa ser mais recente.

A plataforma mantém o destino autorizado e os protocolos originais. A autorização de um CRM substituído deixa de valer mesmo que ele esteja desconectado durante a troca. A plataforma registra o identificador da operação para evitar duplicação da mesma resposta ou encerramento. Os dados da fila e os rascunhos não são persistidos no CRM.
