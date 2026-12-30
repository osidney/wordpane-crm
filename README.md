<p align="center">
  <img src="public/brand/wordpane/symbol.png" width="76" alt="Símbolo da WordPane">
</p>

<h1 align="center">WordPane CRM</h1>

<p align="center"><strong>Do primeiro comentário no Instagram ao pós-venda.</strong><br>
Atendimento, vendas, marketing e operação com o histórico de cada cliente em um só lugar.</p>

<p align="center">
  <a href="#por-dentro-do-crm">Conhecer o CRM</a> ·
  <a href="#teste-local">Testar localmente</a> ·
  <a href="INSTALL-IA.md">Instalar</a> ·
  <a href="docs/api-v1.md">Integrar</a> ·
  <a href="docs/versoes.md">Ver versões</a>
</p>

[![Conversa de WhatsApp com Marina Costa, histórico de atendimento, responsável e próxima visita técnica](docs/imagens/atendimento.png)](docs/imagens/atendimento.png)

Na conversa acima, Marina já combinou uma visita. Quem assume o atendimento vê a etapa da negociação, ouve o áudio, confere o compromisso e encontra o responsável sem pedir que ela explique tudo de novo.

> As imagens são capturas do WordPane CRM em ambientes de demonstração. Clique para ampliar. As contas, os números e os resultados são ilustrativos. As telas disponíveis dependem dos módulos, das permissões e das integrações de cada empresa.

## Por dentro do CRM

| O que você quer fazer? | Onde começar |
|---|---|
| Organizar o dia e distribuir trabalho | [Meu dia, Agenda, Tarefas e Projetos](#rotina-da-equipe) |
| Atender e acompanhar cada cliente | [Caixa de entrada, contatos e etiquetas](#atendimento-e-contatos) |
| Transformar uma oportunidade em receita | [Prospecção, funis, propostas e financeiro](#vendas-e-financeiro) |
| Descobrir quais ações geram negócios | [Redes sociais, campanhas e anúncios](#marketing-e-redes-sociais) |
| Delegar com limites e acompanhar decisões | [Agentes de IA e Laboratório](#agentes-de-ia) |
| Consultar a operação por módulo ou cliente | [Negócios e Agenda](#módulos-de-negócios) |
| Entregar serviços, suporte e treinamentos | [Portal do cliente e cursos](#portal-do-cliente-e-cursos) |
| Acompanhar a evolução da empresa | [Resultados e Inteligência](#resultados-e-inteligência) |

### Uma venda acompanhada de ponta a ponta

1. **Interesse.** Uma pessoa comenta “quero” em um Reel. Uma regra da conta pode responder ao comentário e iniciar o contato pelo Direct, conforme as permissões da rede.
2. **Atendimento.** A equipe identifica o contato, aplica uma etiqueta, registra a necessidade e combina o próximo passo.
3. **Negociação.** O vendedor abre a oportunidade no funil, indica o valor e agenda uma visita. A equipe encontra a atividade na Agenda e em Meu dia.
4. **Fechamento.** O vendedor prepara a proposta com o catálogo de serviços. Com a aprovação, pode formalizar o contrato e emitir a cobrança vinculada à negociação.
5. **Entrega.** A empresa organiza o trabalho em tarefas, libera materiais no portal e acompanha solicitações. Em Resultados, compara as vendas com a origem registrada.

Cada etapa pode ser conduzida pela equipe. A empresa escolhe quais regras ativar e quais decisões delegar aos agentes.

## Rotina da equipe

**Meu dia** reúne as pendências individuais e da equipe. Abra uma prioridade para retomar a conversa, conferir a proposta ou reagendar o retorno que ficou para trás.

[![Meu dia com prioridades, agenda, atendimentos em espera, tarefas e vendas](docs/imagens/inicio.png)](docs/imagens/inicio.png)

| [Agenda integrada](docs/agenda-integrada.md) | [Tarefas](docs/tarefas.md) e projetos |
|---|---|
| [![Calendário mensal com os compromissos de cada módulo](docs/imagens/agenda.png)](docs/imagens/agenda.png) | [![Quadro Kanban com destaque de cor nos cartões das tarefas](docs/imagens/tarefas.png)](docs/imagens/tarefas.png) |
| Filtre reuniões, ações comerciais, prazos, cobranças e publicações. Abra o registro de origem, configure a disponibilidade e bloqueie horários. | Use lista, Kanban, linha do tempo, calendário ou matriz. Organize responsáveis, subtarefas, comentários, anexos, tempo gasto e recorrências. |

Em **Tarefas → Organizar → Aparência dos cards**, escolha o visual padrão, uma faixa lateral ou um fundo suave. A cor pode seguir a prioridade, a primeira etiqueta ou a lista. A preferência é individual.

[Conectores de agenda](docs/agenda-conectores.md) · [Google Agenda](docs/google-agenda-wordpane.md) · [Gestão por área](docs/gestao.md)

## Atendimento e contatos

Em **Caixa de entrada → Equipe**, os usuários podem trocar mensagens privadas de texto. A conversa fica separada do atendimento externo e dos robôs. Em **Central de ajuda → Suporte do CRM**, a equipe pode preparar um pedido para o canal de suporte configurado pela empresa e revisar as informações antes de encaminhar.

- **Caixa de entrada.** Filtre conversas não lidas e em espera. Recolha a lista para ganhar espaço, atribua o atendimento, registre notas internas e acompanhe prazos de resposta.
- **Mensagens.** Use respostas rápidas, assinaturas, áudio, imagens e anexos conforme o canal. Abra uma prévia da mídia, procure mensagens e alterne entre atendimento humano e IA.
- **[Loja na conversa](docs/loja-na-conversa.md).** Consulte pedidos, entregas e compras digitais. Use `/produto` para selecionar um produto ou oferta, revisar a resposta e, após o envio, vincular a negociação. Acompanhe cliques e compras associadas em Resultados.
- **Contatos.** Consulte o histórico, a origem e os negócios vinculados. Use segmentos e etiquetas com cores próprias para localizar públicos e identificar interesses.
- **Regras e retornos.** Classifique contatos por evento, teste as condições e crie tarefas de acompanhamento. Organize follow-ups e respeite a autorização de cada contato para campanhas.
- **E-mail.** Conecte caixas de correio, use modelos e acompanhe trocas com o cliente junto aos demais canais disponíveis.

| Conexão | Uso no CRM |
|---|---|
| WhatsApp Cloud API e Uazapi | Atendimento por WhatsApp. Na Uazapi, o pareamento por QR Code permite usar a instância configurada pela empresa. |
| Instagram, Messenger e TikTok | Conversas pelos conectores próprios, conforme os recursos autorizados em cada conta. |
| WAME | [Configurações → Canais → WAME](specs/192-wame-multicanal/quickstart.md) fica disponível por padrão para administradores autorizados. Cadastre a chave e escolha os canais de cada instância entre WhatsApp oficial, Instagram Direct, Messenger e Telegram. |
| Zernio | Perfis sociais conectados, publicação, interações e mensagens quando a rede e o plano oferecem acesso. |

[Guia da caixa unificada](docs/caixa-unificada.md) · [Cadastro integrado da Meta](docs/embedded-signup.md) · [Integrações da edição WordPane](specs/083-integracoes-wordpane/spec.md)

## Vendas e financeiro

| Funil de vendas | Propostas |
|---|---|
| [![Negociações separadas por etapa, com valor, prioridade e próxima ação](docs/imagens/funil.png)](docs/imagens/funil.png) | [![Painel de propostas comerciais do WordPane CRM](docs/imagens/propostas.png)](docs/imagens/propostas.png) |

**Prospecção.** Pesquise leads em 18 fontes, organize listas com etiquetas e revise duplicatas antes de importar. Use o Radar para identificar oportunidades e abra uma negociação por serviço, com responsável e próxima ação. A coleta por si só não envia mensagens. [Veja como testar o fluxo](specs/230-prospecting/README.md).

**Funis.** Personalize etapas e acompanhe valor, prioridade, responsável, origem, etiquetas, última interação e próxima ação. Abra a conversa pela oportunidade para retomar o atendimento.

**Vários serviços para o mesmo cliente.** Em **Contatos → Serviços e negócios → Nova negociação**, crie um cartão para cada demanda. Por exemplo, registre a criação de um site com pagamento único e a gestão de tráfego com cobrança mensal. Cada cartão tem sua própria etapa, proposta, responsável e próxima ação. A ficha do cliente separa os valores em negociação dos serviços já contratados.

**Propostas, serviços e contratos.** Reaproveite itens do catálogo, prepare orçamentos, acompanhe propostas e organize as condições do serviço contratado. Consulte o [guia de serviços, planos e contratos](docs/servicos-e-contratos.md).

**Cobranças e recorrências.** Configure o Asaas em **Configurações → Cobranças**, selecione o ambiente e cadastre o webhook. Na negociação, confira pagador, vencimento e forma de pagamento antes de emitir. O histórico registra o andamento da cobrança. Pix, boleto e cartão dependem da conta e da operação.

> Para experimentar a emissão, use o ambiente Sandbox do Asaas. Nesse modo, a cobrança é de teste e o envio por WhatsApp fica desativado.

**Notas fiscais.** Emita NFS-e de serviço pelo Emissor Nacional com certificado A1, Asaas ou Notaas. Vincule cobranças e contratos, revise rascunhos e acompanhe a autorização. Consulte os pré-requisitos e os ambientes no [guia de notas fiscais](docs/notas-fiscais.md).

## Marketing e redes sociais

| Desempenho orgânico | Conversões de anúncios |
|---|---|
| [![Indicadores e gráficos de desempenho de uma conta social](docs/imagens/desempenho.png)](docs/imagens/desempenho.png) | [![Funil de conversões e resultados atribuídos aos anúncios](docs/imagens/conversoes.png)](docs/imagens/conversoes.png) |
| Compare períodos, publicações, interações e evolução da audiência de cada conta. | Relacione o investimento aos contatos, às oportunidades e às vendas identificadas no CRM. |

- **Estúdio de conteúdo.** Escolha perfis e formatos, prepare mídia e legenda, confira a prévia e salve um rascunho ou agende a publicação. Use a biblioteca e o calendário para acompanhar a pauta.
- **Equipe editorial e aprovações.** Defina orientações, destinos e frequência. Envie materiais para revisão no portal do cliente e acompanhe ajustes antes de publicar.
- **Automações do Instagram.** Escolha as publicações, defina palavras-chave e configure respostas públicas ou privadas. Consulte comentários, menções e avaliações nas contas compatíveis.
- **Formulários e campanhas.** Crie formulários, acompanhe respostas e organize públicos, modelos e envios com base em segmentos e permissões.
- **Marketing.** Acompanhe anúncios da Meta e do Google, site e SEO, conversões e análises com IA. Ao analisar a origem de uma venda, diferencie um anúncio identificado por rastreamento de uma origem informada manualmente. Vendas sem evidência de origem podem aparecer como não identificadas.

[Redes sociais](docs/marketing-redes-sociais.md) · [Automações do Instagram](docs/instagram-post-automation.md) · [Formulários](docs/formularios.md) · [Atribuição e conversões](docs/atribucion-capi.md)

## Agentes de IA

[![Central de agentes com o resumo do Atlas e oportunidades de atendimento, vendas, tarefas e agenda](docs/imagens/agentes.png)](docs/imagens/agentes.png)

O radar mostra situações que precisam de atenção, como uma conversa fora do prazo ou um retorno comercial atrasado. Abra a origem, defina o objetivo da missão e confira quais ações o agente poderá executar.

1. **Conecte o provedor.** Na Central de IA, escolha conexões e modelos por função. OpenAI, OpenRouter, Anthropic e Google Gemini oferecem opções conforme a capacidade de cada modelo. Em áudio e voz, há também a opção de usar ElevenLabs.
2. **Configure o especialista.** Escolha um modelo da biblioteca ou crie um agente. Defina instruções, conhecimento, canais, horários e limites de atuação.
3. **Simule.** Use o Laboratório para testar cenários antes de liberar o atendimento. Confira as respostas e quais ações exigiriam aprovação.
4. **Defina a autonomia.** Comece com observação ou revisão humana. Autorize a execução automática somente nas áreas e ações desejadas.
5. **Acompanhe.** Revise decisões pendentes, ações executadas ou bloqueadas, custos e resultados. Pause missões ou assuma a conversa quando necessário.

[Configuração dos agentes](docs/central-de-agentes.md) · [Roteiros de homologação](docs/agentes/README.md) · [Áudio e voz](docs/voz-zernio.md)

## Portal do cliente e cursos

| [Portal do cliente](docs/portal-do-cliente.md) | [Cursos e treinamentos](docs/cursos.md) |
|---|---|
| [![Página inicial do portal com os recursos liberados ao cliente](docs/imagens/portal.png)](docs/imagens/portal.png) | [![Administração de cursos e treinamentos no CRM](docs/imagens/cursos.png)](docs/imagens/cursos.png) |
| Convide o cliente a partir do atendimento. Em `/portal`, ele acompanha propostas, documentos, pendências, aprovações e solicitações conforme o acesso concedido. | Organize trilhas, módulos, aulas, materiais e certificados. Libere matrículas, acompanhe o progresso e receba dúvidas da aula como solicitações. |

O aluno pode retomar a aula, fazer anotações e alternar o player entre os modos normal, teatro e tela cheia. O módulo aceita vídeos do YouTube, Vimeo e Bunny Stream conforme as permissões de incorporação.

## Módulos de negócios

Abra **Negócios** ao lado do título de um módulo ou acesse **Configurações → Módulos → Painel de negócios**. Cada pessoa vê as áreas ativas que pode consultar. Com a Agenda habilitada, o painel mostra os compromissos dos próximos sete dias. Clique no compromisso para chegar à ficha de origem.

| Área | Rotina da equipe |
| --- | --- |
| Agências e Projetos | Revisar entregas, aprovações e contratos, distribuir etapas e acompanhar prazos e responsáveis. |
| Agro | Relacionar propriedades, safras e contatos às cotações em Propostas. |
| Advocacia | Localizar casos, fazer a triagem e consultar prazos por responsável com acesso restrito à ficha. |
| Clínicas, Barbearias e Estéticas | Consultar horários livres, profissionais, retornos e pacotes de atendimento conforme o serviço. |
| Academias e Pet shops | Acompanhar matrículas, turmas, pets e reservas com acesso aos registros da Agenda. |
| Cardápio e Pedidos | Filtrar a fila da loja por origem, comprador, número e situação do pedido. |

Em **Por cliente**, procure o nome ou telefone para consultar até cinco registros por área. Quando há vínculos disponíveis, a opção **Ver painel** nos detalhes da conversa também abre essa visão.

## Resultados e Inteligência

[![Painel comercial com evolução das vendas, origem, conversão do funil e resultados por pessoa](docs/imagens/vendas.png)](docs/imagens/vendas.png)

Em **Resultados**, compare períodos e filtre indicadores comerciais, atendimento, marketing, operações e financeiro. Acompanhe valor vendido, negócios ganhos, taxa de fechamento e ticket médio. Confira o tamanho da amostra e o período antes de interpretar uma variação.

Em **Inteligência**, consulte clientes, oportunidades, metas e receita. Use **Perguntar ao CRM** para explorar uma questão da operação, como “Quais negociações estão sem próximo passo?”. Confira os registros que sustentam a resposta.

[Guia de Inteligência](docs/inteligencia.md) · [Central de gestão](docs/gestao.md)

## Configuração da empresa

| Área | O que ajustar |
|---|---|
| Primeiros passos | Siga o guia inicial, conecte os canais e valide o primeiro atendimento. A Central de ajuda fica disponível no menu lateral. |
| Equipe e acesso | Convide usuários por link ou e-mail, configure perfis, autorize conexões e gerencie sessões. O acesso integrado à área de clientes depende do vínculo da instalação. |
| Marca e aparência | Personalize logotipo, cores, menu lateral, temas e telas de entrada do CRM e do portal. Organize módulos, grupos e favoritos. |
| Instalação e notificações | Instale a [PWA](docs/pwa-push.md) em dispositivos compatíveis e ajuste notificações e som do chat. |
| Módulos por segmento | Habilite os recursos da operação, como clínicas, estética, barbearias, academias, pet shops, advocacia, agências, agro e cardápios digitais. |

## Teste local

Use um clone do repositório com Git, Docker Compose, OpenSSL e Node.js 22.13.1 ou superior. A preparação cria um ambiente local com banco e credenciais próprios.

```sh
node scripts/local/preparar.mjs
export SOURCE_COMMIT=$(git rev-parse HEAD)
docker compose --env-file .env.local-test -f docker-compose.local.yml build app
docker compose --env-file .env.local-test -f docker-compose.local.yml up -d --wait
node --env-file=.env.local-test scripts/local/configurar.mjs
```

Abra o [CRM local](http://127.0.0.1:3220) e o [simulador](http://127.0.0.1:3221). Consulte `LOCAL_ADMIN_EMAIL` e `LOCAL_ADMIN_PASSWORD` no arquivo privado `.env.local-test`. Preserve esse arquivo se quiser reutilizar os volumes de teste.

O [roteiro de teste local](docs/teste-local.md) inclui atendimento, cobrança e atualização em ambiente isolado.

## Instalação

A aplicação usa Next.js, TypeScript e PostgreSQL 16. O contêiner escuta na porta interna `3000`, grava mídia em `/data` e aplica as migrações ao iniciar. Defina `APP_BASE_URL` com o endereço da instalação para que sessões e webhooks usem o domínio correto.

### Dokploy

Siga o [guia de instalação](INSTALL-IA.md) para compilar o Dockerfile ou usar uma imagem disponível no GitHub Container Registry. Para um pacote privado, configure uma credencial de leitura. Confira a versão da imagem antes de atualizar e preserve o banco, os segredos e os volumes da instalação. Faça um backup recuperável antes de aplicar migrações.

### Docker Compose com domínio próprio

Em uma instalação nova, aponte o domínio para o servidor e reserve as portas 80 e 443 para o Caddy. Use o pnpm indicado em [package.json](package.json) e substitua o domínio do exemplo.

```sh
pnpm install --frozen-lockfile
pnpm init-env --domain crm.exemplo.com
docker compose build app
docker compose up -d
docker compose ps
curl --fail https://crm.exemplo.com/api/health
```

O instalador gera `.env` com permissões restritas. No primeiro acesso, crie a conta do proprietário. Ative os conectores necessários nas variáveis de ambiente, reaplique o Compose e cadastre as chaves na interface. Mantenha as credenciais fora do Git.

### Outras plataformas

Há modelos para [Render](render.yaml), [Fly.io](fly.toml) e [Railway](railway.toml). Configure o armazenamento persistente, as variáveis e o acesso ao código ou à imagem conforme o provedor.

## API e desenvolvimento

| Referência | Finalidade |
|---|---|
| [API v1 e MCP](docs/api-v1.md) | Autenticação, escopos, exemplos de requisições, webhooks e ferramentas para assistentes. |
| [OpenAPI da API pública](src/server/api-v1/openapi.json) | Contrato das rotas para integrações externas. |
| [OpenAPI dos bots](docs/openapi.json) | Contrato de integração com agentes externos. |
| [Variáveis de ambiente](.env.example) | Configuração da instalação e dos conectores opcionais. |
| [Padrão visual](docs/padrao-visual.md) | Referência para manter a interface consistente entre os módulos. |

Para desenvolver, instale as dependências com `pnpm install --frozen-lockfile` e confira os scripts em [package.json](package.json). Execute as verificações na raiz do projeto.

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Versões e licença

- [Índice de versões](docs/versoes.md) — localize uma versão e a publicação que incorporou suas mudanças.
- [Histórico detalhado](CHANGELOG.md) — confira funcionalidades, correções e instruções de atualização.
- [Releases no GitHub](https://github.com/osidney/wordpane-crm/releases) — consulte as entregas vinculadas às tags do repositório.

O WordPane CRM preserva os créditos do [projeto de origem de Kevin Belier](docs/historico-base.md) e é distribuído sob a [licença MIT](LICENSE).
