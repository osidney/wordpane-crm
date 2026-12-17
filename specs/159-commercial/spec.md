# 1.11.0 · Inteligência comercial

Em Agentes de IA → Comercial, o proprietário encontra Oportunidades, Recuperação e Reativação. O acesso aos módulos de origem continua necessário. A fila em Resultados permanece disponível.

## Ficha da oportunidade

A fila inicial contém até 20 conversas de negociações abertas com sinais de urgência. A busca por nome ou telefone também encontra negócios sem pontuação. Contatos arquivados, grupos, conversas de teste e etapas finais ficam de fora.

A temperatura considera expressões explícitas nas 20 mensagens de texto mais recentes do cliente. Uma revisão humana, com motivo e nome do revisor, prevalece sobre a classificação sugerida. O atraso de atendimento afeta apenas a ordem na fila. A detecção por palavras em português pode errar quando há ironia, negações ou citações.

Para registrar uma objeção, selecione a mensagem, confira o tipo, ajuste o texto e salve como rascunho, rejeite ou aprove. A aprovação libera a cópia para uso manual. A revisão é vinculada à negociação e à mensagem. O histórico comercial registra a ação sem copiar o conteúdo da conversa.

## Estimativa por etapa

A taxa de fechamento usa os negócios encerrados que passaram pela etapa antes do último evento de ganho ou perda observado. Exclui registros com data aproximada, negócios retirados do funil e casos reabertos que continuam abertos. Considera os 180 dias completos anteriores no fuso da empresa. A base abrange os 120 primeiros dias. A validação usa os 60 dias seguintes. Cada negociação entra uma vez. Exigimos pelo menos 30 negócios na base, com ganhos e perdas, e 10 na validação. O erro em pontos percentuais é a diferença absoluta entre as taxas das janelas. A estatística descreve a etapa e pode divergir do resultado de uma venda individual.

## Recuperação e reativação

Uma sequência por etapa reutiliza o construtor de follow-up e comporta até três retornos, com regras de autorização. Confira a fila antes de habilitar automação. Uma resposta, intervenção humana, mudança de etapa ou encerramento interrompe a sequência. A migração 0160 corrige sequências antigas com JSON serializado duas vezes e redefine o início das regras afetadas para impedir entradas retroativas.

Para reativar clientes, selecione uma conexão de WhatsApp e defina etapa, serviço, inatividade e intervalo entre campanhas. A prévia explica exclusões. A confirmação cria um rascunho para revisar em Campanhas. A frequência é o intervalo mínimo desde a última campanha e não programa recorrência. As condições de contato são verificadas novamente antes do envio.

## Propostas

Com o módulo de propostas ativo, adicione itens do catálogo e confira quantidades e desconto. A autorização excepcional vale para a composição revisada. Alterações de preço, produto ambíguo ou desconto acima de 50% impedem o uso da proposta desatualizada. O proprietário associa produtos complementares e registra a justificativa. Recusar uma sugestão não aciona o cliente. Cobranças e agendamentos continuam separados.

## Verificação

Rodar `node scripts/agent-pilot.mjs` com Docker local e banco descartável. O piloto usa simulação de provedores e testa restauração de backup. Para homologação externa, usar uma instalação e um destinatário de teste autorizados.

## Retomada individual pelo agente da rota

As prioridades e a busca na ficha são paginadas em grupos de 20 conversas. Nas duas entradas, o proprietário pode planejar um retorno manual, um rascunho sujeito a revisão ou um envio único do especialista da rota. Consultar a prévia não gera uma mensagem. O proprietário confere o nome e a versão da equipe e autoriza explicitamente o envio. Alterar o prazo ou o modo limpa a autorização.

O Follow-up precisa estar ativo e ter consentimento registrado do cliente. A última mensagem válida deve ser de saída. A prévia consulta a última entrada textual e a última participação da equipe para avaliar a rota publicada naquele canal e horário. Exige modo automático, acesso ao histórico e permissão de follow-up automático, sem transferência pendente de revisão. A operação usa o modelo e o contexto de custos do agente publicado. A IA pode recusar uma retomada sem contexto. As sequências do construtor preservam sua configuração independente.

A criação grava a confirmação com identificador de agente, revisão, etapa e mensagem de referência dentro do passo da fila existente. O servidor verifica novamente a rota no agendamento, no processamento e antes do envio. Troca de especialista ou publicação de uma nova versão impede envio pelo perfil alterado. O operador acompanha, pausa ou interrompe a execução na fila do Follow-up. Não há reenvio automático em caso de confirmação incerta.

Em Recuperação, os resultados agrupam as sequências e retornos individuais por etapa de origem e pela data de início nos últimos 30 dias. Cada execução conta uma vez para envio, resposta posterior e ganho posterior. A janela abre no primeiro envio registrado e termina no primeiro envio de outro retorno para a mesma conversa (respostas) ou negociação (ganhos). Eventos históricos aproximados não contam como ganho. O indicador mede associação temporal, sem inferir causa nem afirmar entrega ao aparelho.
