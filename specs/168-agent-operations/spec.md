# Operação de agentes e equipes no WordPane

Entrega local consolidada 1.21.0. Os números abaixo organizam as etapas do roteiro e não representam publicações independentes.

| Etapa | Entrega | Como conferir |
| --- | --- | --- |
| 1.15 | Identificação na caixa de entrada | Abrir uma conversa, conferir responsável, última atuação e histórico. A autoria depende de registro do remetente. |
| 1.16 | Biblioteca de 100 agentes e 30 equipes | Buscar segmento, alternar cards/lista, paginar e favoritar. Preferências são locais ao navegador por conta e organização. |
| 1.17 | Equipes e modelos privados | Criar com perfis existentes, modelos e perfis novos. Duplicar sem conceder automaticamente autorização para dados de negócio. |
| 1.18 | Fluxos e transferências entre equipes | Revisar as regras da equipe e condições no editor. Uma troca depende de destino elegível no canal, etapa e horário. |
| 1.19 | Consultas setoriais | Autorizar individualmente em Permissões. O módulo precisa estar ativo e o responsável pela publicação precisa manter acesso. |
| 1.20 | Criação assistida | Descrever o negócio no Criador e análise. A sugestão validada usa Atlas e até cinco especialistas. Conferir o rascunho no canal de teste. |
| 1.21 | Laboratório e indicadores | Simular o percurso por mensagem e analisar o desempenho. O percurso por regra não valida o modelo nem entrega real. |

## Restrições e segurança

- A central possui uma publicação conjunta. Até 40 perfis, 200 regras e 200 transferências no total. Compartilhar um perfil também compartilha sua política. Se duas equipes precisarem de permissões diferentes, duplique o agente.
- O atendimento iniciado sem agente anterior usa as prioridades globais. Em escopos coincidentes o agente compartilhado usa a regra elegível de maior prioridade. Prefira escopos separados por canal ou funil.
- Consultas de negócio são opcionais. A leitura ocorre durante a geração real, limitada aos registros do contato e aos módulos autorizados. Não são enviados URLs de uso interno, IDs de processos, anotações nem prazos jurídicos. Não há gravação automática nesses módulos. Clínicas, estética e advocacia usam apenas Copiloto. O agente recebe no máximo cinco registros por módulo.
- A versão da equipe, o contato, os acessos e os dados setoriais relevantes são conferidos antes do envio. Alterações podem invalidar uma sugestão pendente.
- A IA não se torna o responsável comercial. O nome do autor acompanha a mensagem quando registrado. No histórico, sequências de autores não provam transferências. As transferências explícitas vêm de turnos com envio e origem registrada.
- Ações externas, custos e disponibilidade de integrações requerem homologação separada. Não ativar canais reais em testes da biblioteca.

## Exemplo de revisão sem ativação

Em **Agentes de IA → Agentes → Minhas equipes → Criar equipe**, monte uma equipe de demonstração para a primeira conversa comercial.

1. Em **Identificação**, dê um nome exclusivo à equipe.
2. Em **Integrantes**, combine um perfil da biblioteca para triagem com um especialista criado do zero. Reutilize um agente instalado só quando as permissões puderem ser compartilhadas.
3. Em **Entrada**, escolha o perfil de triagem e confira o canal e o funil.
4. Em **Fluxo**, revise a ordem das regras. Para evitar que outra equipe assuma a conversa, confira também as regras globais.
5. Em **Transferências**, defina quando passar ao especialista e quando chamar uma pessoa.
6. Em **Revisão**, use **Aplicar ao rascunho**. No Laboratório, selecione o rascunho e simule uma saudação, uma dúvida comercial e um pedido de atendimento humano. Confira o destino de cada passo e veja a justificativa. Uma rota que já era exclusiva para a equipe humana não comprova que o agente fez a transferência.

Para revisar sem consumo de IA, use a simulação por regras. Não publique a central durante essa avaliação. A biblioteca privada também faz parte do rascunho e as cópias pendentes são perdidas ao descartá-lo.
