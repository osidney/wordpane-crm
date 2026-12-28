# Prospecção e extração de leads · WordPane CRM 6.6

## Fluxo para homologação

1. Abra Prospecção e confira o resumo, o consumo mensal, o histórico e o Radar. Em Configurar, use uma chave Apify da própria organização. Revise o teto de cada fonte, a quantidade máxima e o orçamento mensal antes de autorizar buscas externas.
2. Em Listas, crie uma lista por oferta ou região. Em Extrator de leads, escolha segmento, região, serviço, fontes e filtros. Confira o destino e o custo máximo. O modo inicial apenas salva resultados. Nenhum envio é autorizado pela descoberta de dados públicos.
3. Para verificar a classificação, escolha etiquetas disponíveis e configure regras. Uma condição de site ausente descreve os dados da descoberta. Isso não comprova que uma empresa não tem site. As regras de alta aderência exigem evidência e análise. O vínculo de etiquetas de prospecção é independente das etiquetas do contato.
4. Em Empresas, use Filtros para localizar uma lista, uma etiqueta ou uma fonte. A seleção funciona entre páginas e comporta até 100 empresas. Organizar adiciona a uma ou mais listas em operações sucessivas, permite retirar da lista atual e aplicar etiquetas. Arquivar uma lista mantém as fichas. Se a lista estava em uma busca recorrente, revise o destino antes de prosseguir.
5. Use Levar ao CRM para conferir a prévia. Confira as empresas repetidas ou ambíguas antes de salvar os registros elegíveis. Confira primeiro Somente contatos e depois Contato e negociação. Teste Site institucional e Tráfego pago para o mesmo cliente. Confira no funil o cartão principal, a etapa, o histórico, o responsável, o ciclo e os próximos passos. As propostas e cobranças podem seguir pelo fluxo da negociação escolhida.
6. Em Radar, ative uma regra de monitoramento de anúncios, vagas, iFood, site não identificado ou expressões de interesse. Você pode analisar os últimos 250 resultados salvos sem nova busca externa. Confira o contexto e a fonte. Analisar com IA requer a configuração de IA do CRM e pode consumir créditos. Nenhum sinal envia mensagem.
7. Para delegar a qualificação, escolha o modo de revisão por IA, um agente publicado com permissão de qualificação e um vendedor. A opção de abrir negociação automaticamente começa desligada e requer funil e etapa em aberto. Apenas resultados de alta aderência com evidência entram nessa automação. Conflitos exigem revisão. O envio pelo WhatsApp segue um fluxo separado e suas permissões de comunicação.
8. Verifique as filas de Abordagens e Cadências. Em Resultados, compare extrações, serviços, fontes, custos, negociações e vendas. O agrupamento por fonte usa a primeira origem observada em cada descoberta. Extrações antigas de várias fontes sem rastreabilidade individual não recebem uma origem presumida. Os custos em dólar e os recebimentos em reais são exibidos separadamente.
9. Exporte em Excel ou CSV por seleção ou lista ativa. A exportação segue as permissões de contatos e não inclui segredos. Cada arquivo comporta 5.000 empresas por lista. Divida listas maiores.

## Fontes

- Empresas incluem Google Maps, CNPJ, Bing Maps e sites.
- Redes sociais incluem Instagram, LinkedIn, Facebook, TikTok, YouTube, Threads, X, Pinterest e Reddit.
- Marketplaces incluem iFood, Mercado Livre e OLX.
- Sinais comerciais incluem anúncios ativos da Meta e vagas do LinkedIn.

Os conectores consultam os campos públicos disponíveis em cada fonte. Alguns modos exigem URLs de publicações ou um filtro territorial específico. O resultado pode ser um perfil sem e-mail ou telefone. A conversão exige identificação suficiente ou vínculo manual prévio com um contato. A expansão da descoberta não muda as sete fontes de enriquecimento de fichas existentes.

## Operação

As migrações 0248 a 0250 registram listas, origens, regras aplicadas, negociações por serviço e sinais do radar. A primeira negociação permanece compatível com o cadastro pré-existente. Verifique a restauração de um backup antes de atualizar outra instalação. Uma reversão com dados posteriores deve preservar novos vínculos e sinais.

Os testes unitários e de PostgreSQL usam bancos locais descartáveis com nomes de QA. Para execuções integradas, use a suíte tests/unit/prospect* sem paralelismo de arquivos e as variáveis de ativação de cada cenário. Não execute filas de teste em uma base com dados ou credenciais reais. Os testes de integração usam respostas simuladas da Apify e dos modelos. A validação externa de cada fonte depende do Actor, do contrato, da região e dos limites ativos na conta.
