# Metas por agente e piloto automático

## Critérios e dados

Apenas o proprietário ativo com acesso de gestão aos agentes e leitura do funil pode usar a API de metas. A migração aditiva 0196 cria intelligence_goal por organização. Períodos inclusivos de até 366 dias seguem o fuso do negócio. A moeda é capturada ao salvar a meta. O total equivale à soma das cotas, em unidades ou centavos inteiros positivos. A divisão dá uma unidade extra a cada um dos primeiros selecionados até completar o total. Não se admite interseção de datas para o mesmo agente e indicador. Os nomes dos agentes ficam registrados na criação.

O acompanhamento usa o último estado de cada oportunidade no período e atribui a vitória ao último agente que movimentou a oportunidade no intervalo. Ganhos sem identificação e contatos com conversas de teste ou confidenciais não contam. Valor vendido utiliza o montante atual na moeda da meta. Novo cliente exige a primeira vitória histórica do contato. Recuperação exige uma perda anterior na mesma negociação. Uma cota está atrasada quando o realizado é inferior à fração dos dias completos já decorridos, apenas no período ativo.

## Contrato interno

GET /api/intelligence/goals retorna data local, moeda, agentes publicados ativos e metas não arquivadas com os resultados. POST recebe kind=create, starts, ends, metric, target, allocations e guidance opcional. Cada alocação informa agent e quota. Indicadores aceitos são wins, revenue, clients e recovered. O mesmo endereço aceita kind=archive e id. Um arquivamento encerra as recomendações abertas e preserva as tarefas existentes. O histórico de gestão registra criação e arquivamento.

A orientação opcional informa somente os nomes dos indicadores ativos nas instruções de atendimentos já autorizados. Não inicia conversas. Desligada por padrão, independe da pausa das tarefas automáticas.

## Execução

O painel em Inteligência → Metas e gestão reutiliza as políticas, níveis, diagnóstico, simulação, histórico e reversão da Gestão autônoma. As áreas Metas por agente e Pós-venda começam inativas e aceitam somente a criação de tarefas internas. Metas recomenda uma revisão por cota atrasada. Pós-venda recomenda uma entrega por negociação ganha nos últimos sete dias. O diagnóstico exclui contatos arquivados, confidenciais ou de teste do pós-venda. A execução revalida o acesso, a tarefa permitida, o limite diário, a disponibilidade do registro e o estado da gestão.

## Validação

Executar `pnpm exec vitest run tests/unit/intelligence-goals.test.ts tests/unit/management-*.test.ts tests/unit/agent-team*.test.ts` e o roteiro em tests/e2e/metas-e-piloto.md. A remoção da versão da aplicação não exige apagar a tabela. Arquivar as metas e desativar os dois gestores antes de reverter a aplicação.
