# Comentários do Instagram em publicações do CRM

Em Marketing → Redes sociais → Criar conteúdo, selecione o Instagram conectado ao CRM via Zernio. Marque **Automatizar comentários no Instagram**. O módulo de automações, o canal e a conta precisam estar habilitados, com uma etapa aberta no funil. A opção acompanha a publicação, inclusive no agendamento. Outras redes selecionadas não recebem a regra.

1. Informe a legenda e a mídia. Para usar a IA, indique opcionalmente um destino HTTPS (site, agenda, checkout ou WhatsApp). Escolha **Gerar automação com IA**, confira a sugestão e clique em **Aplicar sugestão** para substituir os campos da regra. Sem o link, a sugestão oferece respostas rápidas. A geração em ambiente local de demonstração é simulada.
2. Revise as palavras, frases e emojis. Separe por vírgula até 12 opções. Uma correspondência basta. Use uma resposta privada e, se desejar, até cinco versões da resposta pública. A resposta pública vem após o envio privado bem-sucedido.
3. Escolha até três links ou respostas rápidas. Por padrão os botões aguardam uma resposta da pessoa. A [Zernio](https://docs.zernio.com/comments/send-private-reply-to-comment) alerta que o Instagram pode recusar botões no primeiro contato e consumir a única tentativa. Ao usar continuação, confira as palavras esperadas no Direct e a movimentação prevista no funil.
4. Selecione a etapa de entrada. Agente preferencial depende da equipe publicada, canal, regras e disponibilidade. Solicitações explícitas de atendimento humano têm prioridade.
5. Salve o rascunho, revise e aprove o envio ou agendamento. A regra só é vinculada quando a conta escolhida tem confirmação de publicação com o ID nativo do Instagram. Confira o estado na biblioteca. Se ainda não houver confirmação, use **Consultar entrega** antes de qualquer novo envio. Gerencie a regra vinculada em Automações de Instagram.

## Leitura dos resultados

Na biblioteca, abra **Conversões da automação** de uma publicação vinculada. O painel exige acesso financeiro. Retornos consideram respostas em até sete dias. O valor atribuído a vendas ganhas não comprova recebimento. A simulação não usa faturamento nem mensagens reais.

## Verificação com uma conta de teste

Antes de usar com clientes, confira o webhook da conta, publique um post de teste e valide o ID de mídia no CRM. Com um segundo perfil, comente o gatilho, confira a mensagem e responda no Direct. Verifique o botão, o destino, o histórico e a etapa. Repita com uma publicação agendada e com um pedido de atendimento humano. Confirme que uma entrega repetida do webhook não gera outra mensagem. A execução dessas etapas envolve ações reais e deve ser feita apenas em contas autorizadas.

## Uma regra para mais de uma publicação · 2.13.0

Em **Automações de Instagram → Nova automação**, escolha o alcance da regra.

- **Selecionar posts e Reels** permite escolher até 500 mídias. Use busca, período e tipo, carregue as páginas necessárias e selecione os resultados filtrados. A lista de IDs também permite indicar uma publicação pelo identificador nativo.
- **Todas** inclui publicações antigas e novas. A regra se aplica a novos comentários.
- **Futuras** exige que a rede confirme a data da publicação a partir da ativação da regra. Sem data confirmada, essa regra não será acionada.

Na criação de conteúdo pelo Marketing, marque **Automatizar comentários no Instagram** e use **Automação da publicação** para vincular uma regra ativa de publicações selecionadas na mesma conta. A adição só ocorre após confirmar o ID do post. Se o conteúdo da regra mudar antes da vinculação, confira o estado na biblioteca. Uma edição na regra compartilhada vale para todos os posts do grupo.

### Exemplo de entrega de catálogo

1. Configure o comentário “CATÁLOGO” ou “😍”. No primeiro Direct, peça que o cliente responda “SIM”.
2. Em **Sequência no Direct**, adicione uma espera por “SIM” e uma ação de arquivo. Essa espera usa a primeira resposta recebida. Se o editor já tiver botões de continuação, use **Converter em sequência** e confira a ordem.
3. Carregue um material de divulgação de até 16 MB ou escolha um arquivo da biblioteca. Aceitamos PDF, imagens JPEG, PNG e WebP (convertidas para JPEG), MP3 e MP4. Para DOC, DOCX e ZIP, o envio é por link. O suporte a anexos depende do provedor e da conta.
4. Adicione uma mensagem com um botão para o site, uma mudança de etapa ou encaminhamento. Uma sequência aceita até 12 ações e três envios entre respostas. A transferência deve ficar no fim. O atendimento por agente respeita as regras do canal.
5. Revise e teste antes da ativação. Verifique a conversa antes de reenviar qualquer arquivo se a rede não confirmar a operação.

Apenas materiais destinados a compartilhamento devem ser adicionados à biblioteca. Qualquer pessoa com o link poderá abri-lo durante a validade. Um link de download vale sete dias. Os links de botão rastreados valem 30 dias. A transferência do arquivo nativo para o provedor usa uma URL temporária separada. O painel conta o primeiro acesso a cada link emitido, excluindo requisições HEAD e prévias identificadas. A contagem não comprova leitura ou download completo, e não mede aberturas de anexos nativos.
