# Central de etiquetas • 3.25.0

## Objetivo

Usar um catálogo por empresa em todos os pontos do relacionamento. A classificação de uma negociação, empresa prospectada, projeto, tarefa ou conversa tem escopo próprio. As regras, a classificação automática e as preferências de atendimento valem para as etiquetas aplicadas ao contato.

## Entrega integrada

- 3.19 • Central com visão geral, catálogo, automações, segmentos e resultados. Os gráficos mostram aplicações e remoções dos últimos 30 dias no horário de Brasília.
- 3.20 • Etiquetas por registro com histórico, verificações do módulo de origem e exibição na Agenda e em Meu Dia. O filtro da Caixa e do Funil reconhece tanto as do contato como as do registro.
- 3.21 • Segmentos com todas ou qualquer uma das etiquetas, exclusões e inatividade. A consulta usa a situação atual. Referências arquivadas devem impedir o envio. Os 11 critérios automáticos disponíveis para contatos são vendas em reais, negociações sem atividade ou prioritárias, última mensagem, propostas em aberto ou expiradas, contratos vigentes ou em renovação, atrasos financeiros, alunos sem progresso e certificados.
- 3.22 • Fluxos com simulação, pausa e histórico de execução. Escolha entre 16 eventos e combine ações compatíveis para adicionar e remover etiquetas, criar tarefa, atribuir conversa e mover negociação. A fila revalida as permissões. O movimento e a execução pertencem à mesma transação. Atribuições originadas pelo próprio fluxo não disparam outro fluxo.
- 3.23 • Contatos e CSV, campanhas, follow-ups e prospecção usam os segmentos. Revalide o público no envio, inclusive supressões por etiqueta. Instagram, formulários, propostas, cursos, financeiro, contratos e conversões entram como fontes dos eventos.
- 3.24 • Classificação manual por padrão. Ative por etiqueta a assistência com revisão ou a atribuição automática por IA. Até 100 opções por empresa e três sugestões por análise. A fila considera a última mensagem elegível de texto recebida por contato. A IA não remove etiquetas por inferência. A orientação do cadastro só entra em agentes com acesso à ficha.
- 3.25 • Indicadores comerciais, auditoria, regras de equipe, validade, exclusividade e mesclagem. As versões acima são etapas de uma entrega local consolidada.

## Operação

Em Configurações → Etiquetas, crie o catálogo. No editor, simule o critério antes de salvar. Ele considera a base existente e reavalia em lotes a cada dez minutos. A remoção automática por mudança de critério afeta apenas vínculos atribuídos dinamicamente. Desligar o critério mantém os vínculos atuais. A validade começa em novas aplicações. Exclusividade atua nas próximas aplicações da categoria e preserva etiquetas protegidas. Os administradores mantêm acesso na restrição por equipe. A mesclagem arquiva a origem e só aceita etiquetas simples, sem dependências operacionais.

Em Automações, simule o evento e selecione as ações antes de ativar. As regras simples anteriores continuam disponíveis. A tela de Resultados conta as vendas ganhas em reais pela classificação atual dos contatos. Cada venda entra uma vez no resumo. Uma venda pode aparecer em vários grupos. Esses indicadores não medem causalidade.

## Verificação

- Fazer backup antes de aplicar 0224 a 0227 juntas e reiniciar o app com o worker. Não habilitar IA nem envios por padrão.
- Em uma demonstração descartável com um único proprietário, usar BEGIN e ROLLBACK envolvendo contact-labels.sql e label-intelligence.sql de tests/e2e. Executar label-workflows.sql em banco migrado vazio e label-segments.sql no cenário isolado descrito no arquivo.
- A suíte label-intelligence-postgres.test.ts aceita apenas LABEL_QA_DATABASE em uma cópia Postgres local descartável chamada qa_labels. Ela grava dados de teste, simula IA e conversões externas e verifica inclusive a mudança real de etapa.
- Abrir as cinco abas como proprietário em desktop e celular e simular um critério. Verificar que as telas respeitam escopo e não enviam mensagens durante a simulação.
