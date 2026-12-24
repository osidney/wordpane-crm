# Persistência

- ai_mission_control guarda a pausa das missões por organização.
- ai_mission identifica o membro proprietário, configuração JSON validada, revisão e próxima execução.
- ai_mission_decision registra o achado, responsável, situação, motivo e efeito. Índices únicos evitam repetir decisões por revisão e efeitos concluídos por empresa.
- agent_expertise_memory guarda o conteúdo criptografado e a autoria de cada fase.
- agent_expertise_probe vincula o teste à orientação, ao especialista, à revisão da equipe e ao conjunto de orientações aprovadas.

A edição de missão invalida aprovações pendentes da versão anterior. Desfazer requer compatibilidade do efeito e do registro atual. Restaurar a aplicação anterior exige preservar a cópia do banco e interromper os processos da versão nova.
