# Portal do cliente

A entrada em `/portal` abre a visão geral. Os links diretos com `?guia=` continuam aceitos e a autorização é reavaliada no servidor. Pendências, agenda e busca levam às telas de origem. O painel não substitui a consulta às faturas externas no Financeiro.

## Acesso

- O gestor administra seu cadastro e os acessos vinculados, solicita orçamentos e tem as funções de suporte e financeiro. Esse papel não dá acesso à administração do CRM.
- Suporte pode acompanhar solicitações. Financeiro pode consultar propostas e cobranças. Cursos, serviços, publicações, notas fiscais e áreas de negócio dependem também dos módulos e vínculos disponíveis.
- O orçamento usa uma solicitação com o prefixo “Orçamento · ”. A equipe responde pelo fluxo de solicitações. O pedido não cria uma proposta ou cobrança automaticamente.
- A foto enviada substitui a imagem exibida no portal, sem editar o perfil público no WhatsApp. Links informados não comprovam vínculo com uma conta.
- Em Minha conta, Segurança permite definir senha com um código próprio e encerrar sessões. Com duas etapas, use código de acesso e senha. Em caso de perda da senha nessa modalidade, a equipe deve conferir a identidade antes de revogar e renovar o convite.
- A busca é local. A interpretação opcional por IA classifica a pergunta em tópicos. Evite colocar dados sensíveis na pergunta. Os registros do painel não são enviados ao classificador.

## Verificação local

Use apenas o simulador local com SMTP apontando para o Mailpit. Execute os testes em sequência. Eles criam e removem registros temporários.

```sh
node scripts/local/testar-portal-cliente.mjs --mailpit
node scripts/local/testar-portal-cliente.mjs --mailpit --two-step
node scripts/local/testar-cursos.mjs --browser
```

Para conferir o fluxo comercial, use `scripts/local/testar-comercio.mjs` com um administrador de teste do simulador. Não use credenciais de clientes.

## Atendimento unificado

A caixa de entrada consulta as solicitações em aberto e as resolvidas no histórico do próprio portal. Em Todos os canais, selecione Portal do cliente. O filtro Aguardando considera solicitações abertas ou em andamento cuja última mensagem veio do cliente. A leitura é individual por membro da equipe. Uma resposta do cliente reabre solicitações resolvidas ou aguardando cliente.

Na conversa, selecione um responsável com acesso de operação ao portal. Para mudar a situação sem responder, selecione outra situação e clique em Atualizar. Ao responder, a situação escolhida é salva junto com a mensagem. O cliente continua recebendo o aviso por e-mail do fluxo de atendimento. O botão Gerenciar abre a solicitação original, inclusive para criação de tarefa quando o módulo está habilitado.

Com a equipe de IA publicada e ativa e acesso ao módulo Agentes de IA, é possível solicitar uma sugestão. O provedor recebe o assunto e o texto das últimas oito mensagens, sem arquivos. A sugestão só é publicada depois de inserida e enviada pela equipe.

A atualização periódica acontece com a aba visível. Novas mensagens sem responsável ou atribuídas ao operador geram avisos na tela. Meu Dia exibe as pendências abertas ou em andamento, e Resultados em Atendimento mostra a situação atual e a evolução das solicitações criadas nos últimos 30 dias. Os indicadores do portal têm período próprio.

Para conferir o fluxo em dois navegadores isolados no simulador com Mailpit, execute `node scripts/local/testar-portal-inbox.mjs` com `LOCAL_ADMIN_EMAIL` e `LOCAL_ADMIN_PASSWORD` de um administrador fictício chamado QA Portal. O roteiro utiliza um contato temporário e envia mensagens somente no simulador.
