# Auditoria de conversões

Em Marketing, abra a área de retorno comercial e clique em **Revisar exportação**. Confira os valores por conta e campanha e confirme o download local. Para desistir antes do download, clique em **Cancelar**. O CRM não envia eventos às plataformas neste fluxo.

O arquivo CSV usa UTF-8 com BOM, ponto e vírgula como separador e vírgula decimal. Os filtros do painel são respeitados. Somente campanhas com leads atribuídos entram, inclusive quando o volume supera a amostra visível de contatos. Nomes, mensagens, identificadores de leads, endereços e identificadores de cliques ficam fora do arquivo.

| Colunas | Significado |
| --- | --- |
| Início, Fim | Datas inclusivas de aquisição dos leads, no formato AAAA-MM-DD. |
| Plataforma, Conta, Campanha | Rede e identificadores publicitários. O prefixo id: conserva zeros à esquerda na planilha. |
| Moeda | Código da moeda dos valores monetários. |
| Leads atribuídos | Total com atribuição comprovada à campanha. |
| Qualificados | Leads que chegaram à qualificação ou foram ganhos. |
| Propostas | Quantidade de propostas relacionadas. |
| Vendas | Negociações ganhas até agora entre os leads adquiridos no período. |
| Investimento | Gasto da campanha no período. |
| Valor ganho informado | Soma dos valores conhecidos das negociações ganhas. Uma venda sem valor informado entra na contagem, sem incrementar a soma. |
| Recebimentos Asaas | Recebimentos vinculados, somente em BRL. Coluna vazia em outras moedas. |

Os agregados podem revelar informações comerciais, especialmente em campanhas pequenas. Compartilhe o arquivo apenas com pessoas autorizadas.
