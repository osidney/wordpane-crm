# Rotas internas do proprietário

- GET /api/agent/missions retorna o estado. POST valida missionCommand e devolve o novo estado. Operações disponíveis em src/lib/ai-missions.ts. A prévia tem até 40 itens. O histórico retorna até 300, priorizando pendências.
- GET /api/agent/missions/radar retorna um resumo por área com destino interno.
- POST /api/agent/missions/plan recebe goal, area e useAI. Retorna sugestão local, do modelo ou local de contingência. Não grava missão.
- GET /api/agent/expertise retorna memórias e especialistas. POST aceita add, probe, approve e retire. Mudanças de contexto podem exigir novo teste.

As escritas exigem sessão de proprietário e mesma origem. Dados financeiros e cotas seguem o fuso da empresa.
