# E-mail marketing · Validação segura

Este roteiro usa uma instalação de homologação descartável, banco isolado com as migrações 0251 a 0253 e SMTP de captura com TLS sem retransmissão. Use contas sintéticas também para os usuários do CRM. O teste pessoal usa SMTP mesmo quando as campanhas estão desabilitadas. Bloqueie toda saída para provedores e destinatários reais. Use imagens próprias e links para páginas de teste controladas.

## Preparação

1. Confira a versão em `/api/health` e abra `/email-marketing` na mesma instalação. Verifique a origem configurada em `APP_BASE_URL` e o armazenamento de mídia de homologação. Comece com campanhas desabilitadas.
2. Prepare duas empresas isoladas, um operador autorizado, um membro sem acesso a campanhas e um perfil sem acesso comercial. Crie contatos fictícios com e-mails distintos, um duplicado, um sem consentimento e um com etiqueta que bloqueia campanhas. Use uma etiqueta exclusiva para o piloto.
3. Confira que o perfil restrito não acessa as listas pela tela nem pela API. O perfil sem acesso comercial não deve ver compras e receita. Um operador sem acesso a Configurações não deve alterar o SMTP ou gerar uma chave.

## Público e edição

1. Registre evidências sintéticas para o endereço principal e o duplicado. Combine etiqueta e UF na lista. Confira as exclusões e a contagem de um envio por endereço. Troque o e-mail de um contato e confirme que a autorização anterior não foi transferida.
2. Salve a lista e crie um rascunho. Arraste blocos, edite a saudação, inclua uma imagem com texto alternativo e um botão, reordene, salve um bloco e um modelo. Reabra e confira a prévia em telas ampla e estreita. Teste uma imagem em formato inválido e um botão sem destino.
3. Configure o SMTP de captura, salve e reabra. Confira que a senha não retorna ao navegador. Envie um teste e verifique o prefixo `[TESTE]`, um único destinatário autenticado e a ausência de métricas de campanha.

## Fila, amostra e falhas

1. Habilite o envio na empresa de teste. Mude o público entre a revisão e a confirmação em duas sessões. Confirme que o sistema exige nova revisão. Depois de agendar em horário de Brasília, inclua um novo contato na lista e retire a autorização de outro. O primeiro fica fora do lote fixado e o segundo não recebe.
2. Pause antes do horário, confira o capturador, retome e aguarde o processamento. A quantidade aceita deve coincidir com os destinatários ainda elegíveis. Repetir a confirmação não deve criar outro lote.
3. Com endereços sintéticos novos, simule A/B/C. Para 30 endereços e amostra de 30%, confira três mensagens por versão e 21 aguardando. Em uma amostra pequena, aguarde a janela ou use a suíte de fila com relógio e dados de teste. Confira a escolha manual e o envio do restante uma única vez. Verifique também o vencedor automático em amostra suficiente na suíte.
4. Confira o limite diário, o intervalo por endereço e a pausa ao trocar o remetente. Use o transporte simulado para recusa ou falha de confirmação. Não repita automaticamente um envio de resultado incerto.

## Interações, integrações e tarefas

1. No capturador, confira o cabeçalho `X-WordPane-Delivery`. Use a chave temporária da empresa de teste e o [contrato de eventos](../../specs/231-email-marketing/contracts/api.md) para simular entrega duas vezes. Espere uma confirmação. Confira chave incorreta (`401`), evento inválido (`422`) e identificador da outra empresa (`404`).
2. Teste a leitura `HEAD` e a abertura do pixel. Clique no link da variante recebida e confira o redirecionamento e a contagem de mensagens com clique. Abra as preferências sem confirmar. O endereço deve continuar elegível até o envio do formulário.
3. Confirme o descadastro e confira a exclusão em todas as listas, inclusive para o cadastro duplicado. Simule devolução e reclamação em dois endereços separados. Uma entrega tardia não pode liberar nenhum deles.
4. Em outro contato autorizado, registre cliques controlados em duas campanhas. Ganhe uma negociação dentro da janela de sete dias. Confira o crédito exclusivo da campanha mais recente, sem somar valores de moedas diferentes. Confira também o cenário fora da janela na suíte de banco.
5. Simule em **Automações** os caminhos com clique, sem clique e com descadastro. Ative uma jornada de teste e aplique a etiqueta a novos contatos. Use a suíte isolada para avaliar os prazos. Verifique a tarefa em Meu Dia e o vínculo ao negócio correto, a etiqueta sem clique e a interrupção após retirada da autorização. Teste duas negociações abertas para o mesmo serviço e confira o pedido de revisão.

## Suítes e encerramento

Execute `pnpm exec vitest run tests/unit/email-*.test.ts` em um ambiente de testes. As suítes PostgreSQL são condicionais. Registre quais foram executadas ou puladas.

- Para público, `EMAIL_AUDIENCE_TEST_DATABASE` aponta exclusivamente ao banco descartável `qa_email` em `127.0.0.1`. A suíte cria e remove seu próprio esquema.
- Para fila, jornadas e rastreamento, use `DATABASE_URL` de um banco local descartável já migrado, por exemplo `qa_email_integracao`. Habilite os respectivos indicadores `CRM_EMAIL_WORKER_POSTGRES_TEST=1`, `CRM_JOURNEYS_POSTGRES_TEST=1` e `CRM_EMAIL_TRACKING_POSTGRES_TEST=1`. A camada SMTP dessas suítes é simulada.

Desative as jornadas e os envios da empresa de homologação. Registre versão, totais, falhas e evidências sem credenciais, tokens individuais ou dados de clientes. Descarte apenas os recursos exclusivos do teste. A aprovação local não comprova entrega por um provedor externo.
