# Briefing comercial da empresa

Ciclo completo. A pesquisa e o histórico introduzem persistência própria.

## Objetivo

Ajudar o vendedor a preparar uma primeira conversa com informações públicas verificáveis da empresa e perguntas relacionadas ao serviço que pretende oferecer.

## Comportamento

1. Na ficha da empresa, **Pesquisar esta empresa** abre o briefing e permite informar o serviço da abordagem. A pesquisa começa sob demanda, após confirmação do custo autorizado. O Apify Google Search é o fornecedor de pesquisa inicial. A síntese usa o provedor de IA configurado no CRM.
2. O briefing mostra a atividade, produtos ou serviços e acontecimentos encontrados. Cada item factual referencia a fonte consultada, com trecho e data de publicação quando disponíveis. Perguntas e hipóteses comerciais ficam em uma área identificada como sugestões da IA.
3. A pesquisa usa a identidade da empresa, incluindo domínio, cidade e outros sinais disponíveis. Evidência insuficiente ou ambígua é apresentada como tal. A ficha continua disponível quando há falha ou ausência de fontes.
4. Cada briefing fica no histórico da empresa. A negociação vinculada no Pipeline abre o mesmo histórico. A visualização respeita o acesso ao módulo e ao registro, e a execução respeita a permissão de operação e o limite de custo configurado.
5. A pesquisa prepara o atendimento. O vendedor continua responsável por editar cadastro, criar oportunidade e enviar mensagens.

## Critérios de aceite

- Uma pesquisa concluída permite rastrear cada afirmação a um trecho da fonte original.
- Uma busca que encontra apenas um homônimo em outra cidade não atribui fatos dessa empresa à ficha.
- Atualizar a página ou abrir a negociação vinculada mostra o mesmo briefing, sem reiniciar a pesquisa.
- Repetição de uma solicitação e cliques concorrentes mantêm uma única execução cobrada para a mesma pesquisa.
- Perfil sem acesso à empresa ou à negociação tem a leitura bloqueada. A execução requer permissão de escrita.
- Falhas de pesquisa e de síntese são apresentadas na ficha e permitem recuperação explícita.
