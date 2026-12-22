# WordPane Intelligence · 2.0.0 local

O proprietário entra em Inteligência pelo menu. O atalho Alt + I ou o botão Perguntar ao CRM abre a consulta no contexto da instalação. As áreas podem ser abertas por /inteligencia?area=clientes, radar, metas ou receita. O painel considera a organização da sessão. O período e a fonte de cada leitura prevalecem sobre a pergunta.

## Escopo reunido nesta versão

| Etapa | Onde verificar | Critério |
|---|---|---|
| 1.71 | Clientes | Conferir fontes e datas do histórico do contato. Revisar a memória antes de usá-la no atendimento. |
| 1.72 | Oportunidades | Comparar negócios parados com propostas e cobranças. Os valores podem se sobrepor. |
| 1.73 | Direção do dia | Abrir as prioridades, preparar o plano e conferir as recomendações na Gestão autônoma. |
| 1.74 | Metas e gestão | Selecionar um agente publicado e definir objetivo e período. Conferir o progresso e a atribuição. |
| 1.75 | Piloto automático | Simular o diagnóstico antes de configurar regras. Verificar limites, autorizações, pausa e histórico na gestão existente. |
| 1.76 | Clientes | Revisar evidências da conversa e pontos de treinamento. |
| 1.77 | Clientes e consulta de retenção | Investigar sinais de risco. A consulta geral destaca clientes com venda ganha e última mensagem há mais de 60 dias. |
| 1.78 | Receita e aprendizado | Conferir a cobertura dos custos e a receita atribuída à mídia. Gastos ausentes deixam o resultado parcial. |
| 1.79 | Receita e aprendizado e Laboratório | Avaliar hipóteses com amostra suficiente, comparar e revisar antes de aprovar. |
| 1.80 | Perguntar ao CRM | Consultar vendas, recebimentos, agenda, clientes, marketing e metas. Seguir o link para executar a ação no módulo de origem. |
| 2.0 | Inteligência | As etapas acima foram integradas em um único pacote local. |

## Limites de interpretação

- O radar indica oportunidades. Uma negociação ganha, uma proposta e um recebimento têm critérios distintos. O retorno após uma ação também pode ter outras causas.
- As sugestões de retenção e treinamento usam sinais do histórico. A equipe precisa confirmar a interpretação. O saldo de mídia não inclui todas as despesas da empresa.
- A consulta por texto usa regras locais. A classificação com modelo é opcional. A voz depende do microfone e do serviço de transcrição configurado. O simulador local bloqueia o envio ao provedor.
- A consulta orienta e oferece atalhos. As permissões de execução continuam nos módulos. A instalação não ativa novos gestores por conta própria.

## Verificação

Aplicar a migração 0196 pelo fluxo normal da aplicação. Rodar a suíte de unidade com Vitest. Para verificar a interface com o seed local, usar scripts/local/testar-inteligencia.mjs com o ambiente local de demonstração e INTEL_DIR apontando para uma pasta existente de capturas. O script exige simulador ativo e apenas um membro. INTEL_UI_ONLY=1 pula a bateria adicional de perguntas. Para testes de escopo e dados isolados, ver tests/e2e/customer-intelligence.md e tests/e2e/metas-e-piloto.md.
