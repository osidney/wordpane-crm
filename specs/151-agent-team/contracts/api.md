# API interna

GET /api/agent/team retorna configuração atual, diretórios, indicadores de 30 dias e histórico. version seleciona uma revisão.
POST /api/agent/team aceita save com revisão esperada e configuração, simulate com cenário, modelo e configuração ou replay com o identificador do turno. O servidor remove padrões de e-mail, URL e sequências de números antes da revisão manual dos dados.
GET /api/inbox/agent-turn?thread=ID consulta a sugestão para a conversa acessível. POST /api/inbox/agent-turn recebe id e op entre reject, apply e send. O envio exige reply. Revisões obsoletas retornam conflito.
