# Inteligência de Marketing · 1.70.0

Consulte também [as seis novas áreas e o roteiro de validação](marketing-170.md).

## Uso

Em **Configurações → Módulos**, o proprietário ativa **Inteligência de Marketing**. Acesse **Marketing → Contas conectadas**. A conexão de anúncios é independente das configurações de envio de conversões e das contas de atendimento. Por padrão o acesso é de leitura.

Para conexões diretas, a instalação precisa de um domínio HTTPS definido em APP_BASE_URL. Registre os retornos OAuth exatos nos aplicativos de cada provedor.

- Google Ads → `https://seu-crm/api/marketing/google/callback`. Configure MARKETING_GOOGLE_CLIENT_ID, MARKETING_GOOGLE_CLIENT_SECRET e MARKETING_GOOGLE_DEVELOPER_TOKEN no servidor. O usuário autoriza o acesso da conta e pode escolher contas acessíveis diretamente ou via gerenciadora.
- Meta Ads → `https://seu-crm/api/marketing/meta/callback`. Configure MARKETING_META_APP_ID e MARKETING_META_APP_SECRET com acesso autorizado a ads_read para as contas atendidas.
- Confira permissões dos aplicativos, autorizações para contas de terceiros e limites com cada provedor antes de usar dados reais. Nunca forneça segredos em suporte ou prints. Autorize e escolha as contas. A Meta exige nova conexão quando o acesso expira.

O simulador local bloqueia os provedores e usa recomendações calculadas. Não insira credenciais reais. Em instalação habilitada, o histórico inicial contempla até 90 dias. A rotina horária revisa os últimos sete dias e tenta recuperar lacunas. A importação respeita a moeda e a data informadas pelo provedor. Quando o fuso do CRM diverge, confira os alertas antes de interpretar um dia isolado.

## Zernio

Em **Contas conectadas**, abra a opção de adicionar conta e escolha Zernio. Use uma chave salva pela organização ou informe uma chave de anúncios dedicada. A conta publicitária deve estar autorizada na Zernio. Acesso a mensagens do Instagram não basta. Consulte a [lista de contas](https://docs.zernio.com/ad-accounts/list-ad-accounts) e os [relatórios disponíveis](https://docs.zernio.com/ad-campaigns/get-ad-tree).

A seleção é por empresa, rede e ID original da conta. A troca de fonte para uma mesma conta Google ou Meta atualiza a conexão e mantém os dados fora da janela de sincronização. Moedas divergentes bloqueiam a troca. Chaves salvas por referência precisam continuar disponíveis. Em caso de histórico incompleto, aguarde a próxima sincronização. Fuso ausente utiliza UTC para calcular a janela. Sem moeda a conta não é importada. Quando a rede limita o detalhamento, a parcela restante é contabilizada no total da campanha, sem criar anúncios fictícios.

Em **Tráfego do site** e **SEO**, use chaves salvas da integração Zernio e selecione uma propriedade já autorizada no Google Analytics 4 ou Search Console. No simulador, use **Consultar chaves salvas** para ver dados fictícios. Otto e Maya analisam indicadores agregados mediante confirmação. Os seis outros especialistas orientam a pergunta e a seleção de dados da IA no painel. Não são bots de atendimento ou rotinas autônomas. O PDF mensal cobre os anúncios. Em **Retorno**, revise a [auditoria CSV](marketing-auditoria.md) antes de baixar. Exportar não envia eventos às redes.

### Gestão opcional

Habilite MARKETING_ZERNIO_WRITES=1 no serviço somente depois de homologar permissões. O simulador bloqueia alterações mesmo com a variável ligada. Apenas o proprietário pode revisar e confirmar, na ficha da campanha via Zernio, pausa ou retomada para Google, Meta, TikTok e X, e orçamento diário no Google. Confira o ID, a conta, a moeda e o valor antes da confirmação. A revisão expira em dois minutos. Se a resposta for incerta, verifique a plataforma antes de repetir. As demais redes e as conexões diretas ficam em consulta.

## Rastreamento

Informe em utm_source um dos valores google, meta, tiktok, linkedin, microsoft, pinterest, amazon, openai ou x. Para anúncios dessa rede, use o ID original em utm_campaign e, quando disponível, utm_content para o ID do anúncio. Exemplo fictício: `?utm_source=linkedin&utm_medium=cpc&utm_campaign=89453&utm_content=1234`.

Use IDs estáveis de campanha e anúncio nos links para os formulários do CRM. Exemplos de parâmetros a configurar no gerenciador correspondente:

- Google Ads — `utm_source=google&utm_medium=cpc&utm_campaign={campaignid}&utm_content={creative}`
- Meta Ads — `utm_source=meta&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_content={{ad.id}}`

Confira em uma visita de teste se a plataforma substituiu os parâmetros e se o redirecionamento preservou a origem. Nos anúncios de WhatsApp, a atribuição depende da referência recebida. Um nome parecido ou um identificador de clique sem vínculo conhecido não prova a campanha. Sem identificador do criativo pode haver atribuição só à campanha. Uma venda sem vínculo fica fora do retorno das campanhas.

## Leitura dos indicadores

- O investimento, os cliques e as impressões vêm das plataformas. Vendas e qualificação seguem o grupo de leads criados no período, inclusive os que avançaram depois. Não equivalem ao faturamento por data do pagamento.
- Receita considera valores das negociações ganhas na moeda selecionada. Recebido é a soma de pagamentos confirmados compatíveis com o vínculo da negociação no Asaas em produção e em BRL. Valor zero indica ausência de recebimentos identificados nessa base. Não representa conciliação universal.
- ROAS divide receita atribuída pelo gasto publicitário. Não mede lucro. O custo por venda considera apenas mídia. O painel evita comparar períodos sem cobertura suficiente.
- Perguntar à IA envolve envio de indicadores e até três mensagens recebidas de uma amostra de até 15 conversas elegíveis ao provedor da empresa. O mascaramento de padrões de telefone, URL e e-mail não elimina todos os dados pessoais. Revise a autorização antes de usar. As classificações são estimativas. A criação de tarefa passa por confirmação.
- O resumo de ontem no Meu Dia aparece ao proprietário com contas conectadas. Registros atribuídos podem mostrar a origem na ficha de Contatos.

## Relatórios e acesso

Os PDFs usam o nome e cor da instalação, período, valores agregados e nomes das campanhas. Revise nomes de campanhas antes de compartilhar. Um link permite a qualquer pessoa que o possua acessar a cópia por sete dias, sem login. O proprietário pode revogá-lo. Revogar não apaga cópias já baixadas.

A opção mensal salva o período anterior no CRM para todas as contas da moeda, quando há dados e sincronização posterior ao mês. A verificação roda por hora. Não dispara e-mail ou mensagem. Desativar o módulo interrompe os ciclos, remove autorizações locais e revoga links, preservando o histórico. Para revogar o consentimento no provedor, use também o painel de segurança da conta Google ou Meta.

## Verificação local

Com a demonstração isolada e Docker local, execute `MARKETING_CONNECT_POSTGRES=1 MARKETING_ANALYTICS_POSTGRES=1 MARKETING_REPORT_POSTGRES=1 pnpm exec vitest run tests/unit/marketing-*.test.ts`. Os testes de PostgreSQL usam bancos descartáveis.

O roteiro `node --env-file="$LOCALENV" scripts/local/testar-marketing.mjs` exige o simulador com um único membro e sem contas de anúncios. Ativa o módulo na demonstração, insere dados temporários, verifica o navegador e limpa os dados criados pelo roteiro.
