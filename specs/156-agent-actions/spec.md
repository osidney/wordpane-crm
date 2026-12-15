# Fluxos de atendimento na versão 1.8.2

## Configuração

Em **Agentes → Canais e regras**, edite a regra e abra **Ramificações**. Selecione um bloco de destino ligado a um perfil ativo. **Ação do destino** mantém a decisão da IA por padrão. Para usar um texto pronto, escolha **Resposta fixa**. Para executar uma operação, escolha uma ferramenta permitida e informe o detalhe e a resposta ao cliente.

Cada destino aceita uma ação direta. As opções incluem tarefa, qualificação, retorno, movimentação de negociação, proposta, desconto, agendamento e cobrança de oferta autorizada. O catálogo, as permissões do perfil, as restrições do bloco e a política do canal continuam valendo. A resposta configurada dispensa a geração pelo modelo. O cliente ainda pode solicitar uma pessoa. Em observação a decisão fica registrada. No copiloto é necessária revisão. Uma aprovação pendente ou um pedido de confirmação não equivale à conclusão da ação.

## PDF no WhatsApp

1. Habilite **Sugerir PDF com aprovação humana** no perfil e permita a ferramenta no destino. Escolha uma regra para WhatsApp.
2. Use **Anexar PDF** com nome simples. O limite é de 5 MB por arquivo e dez PDFs distintos por configuração. Combine o anexo com uma resposta simples. Remova esperas e outras ações diretas do mesmo bloco.
3. Revise o arquivo e a legenda na conversa. A legenda aceita até 1.024 caracteres. Use **Aprovar e enviar PDF** para enviar. A aprovação vale apenas para aquela conversa. O envio pausa a IA. Também é possível responder somente com texto.
4. O armazenamento de mídia da organização recebe o PDF ao anexá-lo. A referência usa o hash do conteúdo. Remover o arquivo de um bloco preserva o conteúdo armazenado para as revisões anteriores. Inclua a mídia no backup. Se o arquivo estiver ausente, anexe novamente antes de publicar.

## Diagnóstico

O caminho mostra a duração da avaliação das condições e da decisão do destino. A duração exclui a espera por atendimento humano e a entrega pelo provedor. Versões antigas podem não conter tempos. **Reavaliar caminho** parte de um bloco visitado e usa a mensagem e a configuração históricas com o contexto atual. A simulação não chama o modelo, não executa operações e não envia mensagens.

**Devolver à revisão** só aparece para sequências com falha antes de iniciar a primeira ação. Exige acesso, contexto ainda válido e aprovação humana na conversa. A devolução fica registrada e só pode ocorrer uma vez. Se houver indício de envio, confirmação, execução parcial ou estado incerto, abra a conversa e confira o resultado antes de intervir.

## Validação e atualização gradual

Execute `node scripts/agent-pilot.mjs` na raiz com Docker, Node e pnpm disponíveis. O script cria um PostgreSQL 16 descartável na interface local, aplica as migrações até 0152, insere uma revisão sintética e aplica duas vezes a sequência de migrações atual. Testa a restauração, a concorrência e o retorno de uma espera após encerrar o primeiro processo e iniciar outro. A expiração da reserva é simulada pelo horário no banco. As integrações são simuladas. O banco da instalação local fica fora do teste.

Para homologar em uma instalação piloto, registre a imagem, a revisão ativa e o estado da fila, verifique o backup do banco e da mídia e mantenha as demais instalações na versão anterior. Confira /api/health e repita os cenários do guia de testes com contas de teste. Interrompa a distribuição em caso de duplicidade, divergência de canal, permissão ou falha de entrega. Desative o atendimento automático afetado, confira ações já executadas e restaure a revisão compatível antes de reverter a imagem. Uma restauração não desfaz mensagens nem cobranças. Com o piloto aprovado, atualize uma instalação por vez e confira versão, fila e erros antes da próxima.

### Ensaiar a instalação e a reversão

Com as imagens Docker disponíveis localmente, rode `node scripts/agent-canary.mjs wordpane-crm:025ee52 wordpane-crm:b74c3ea` na raiz do projeto. O primeiro argumento é a imagem de origem e o segundo é a candidata. A versão esperada vem de package.json. O roteiro usa Docker Compose, OpenSSL, o simulador local em Node e PostgreSQL 16. As imagens auxiliares de docker-compose.local.yml também precisam estar disponíveis. Os projetos de teste têm redes internas, dados sintéticos, nomes aleatórios e nenhuma porta publicada.

O teste cria uma conta descartável na versão original, atualiza a aplicação, conecta o simulador, grava uma regra e tenta sobrescrever uma revisão obsoleta. Verifica o caminho humano e o de copiloto, reinicia a aplicação, preserva o histórico, desativa a configuração de teste, reverte a imagem e reaplica a candidata. A segunda instalação só começa após o piloto passar. Os projetos de teste são removidos ao final.

O teste de recuperação `node scripts/agent-pilot.mjs` também usa pg_dump e pg_restore em outro banco. Compara o conteúdo e o SHA-256 de um PDF sintético recuperado do arquivo de mídia e verifica a retomada da espera em outro processo usando o banco restaurado.

### Conferir uma implantação

Rode `node scripts/agent-rollout-check.mjs --version 1.8.2 --commit b74c3ea --pilot https://piloto.example.com` substituindo a origem pelo endereço autorizado. Omitir o commit deixa de conferir a procedência da imagem. Para auditar instalações já atualizadas, acrescente as origens HTTPS na ordem de verificação. O comando só consulta a saúde. Não ativa a fila, não publica imagens e não interrompe uma distribuição iniciada por outro serviço.

O código de saída 0 indica que os critérios técnicos passaram. O código 1 aponta a primeira falha e 2 indica argumentos inválidos. Verifique também os avisos de webhooks em retentativa. Em implantação manual, aguarde a aprovação de cada instalação antes de iniciar a próxima. Em piloto isolado mantenha a versão fora da fila automática até a decisão de distribuição.
