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
