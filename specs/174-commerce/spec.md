# Serviços, contratos e NFS-e · 1.38.0

## Escopo da entrega

| Etapa | Fluxo | Critério de aceite |
| --- | --- | --- |
| 1.32 | Catálogo | Preço líquido, ciclos, teste e taxa de implantação visíveis. Rascunhos restritos à equipe. |
| 1.33 | Contrato | Modelo, aditivo e pedido externo. Conteúdo aceito imutável, PDF e histórico por contato. |
| 1.34 | Portal | Catálogo, serviços, aceite em duas confirmações, solicitações, pagamentos e notas. Acesso limitado por perfil. |
| 1.35 | Cobrança | Lançamento e assinatura por ambiente e referência. Resposta incerta exige consulta. Não cobrar vínculo legado. |
| 1.36 | NFS-e | Asaas ou Notaas. Rascunho, aprovação, consulta, cancelamento e arquivos sob autenticação. |
| 1.37 | Automação | Lead, tarefas, renovação com novo aceite e sugestões do catálogo para agentes autorizados. |
| 1.38 | Validação | Testes de banco e provedores simulados, compilação e navegação local. Homologação externa separada. |

## Dados e operação

Migrações 0183 a 0185. Cada registro financeiro pertence à organização, ao contato por meio do contrato e ao ambiente original. O contrato guarda os termos e a evidência criptografados. Um gatilho impede alteração do conteúdo após o aceite. As datas de término são limites exclusivos. Para cancelamento, o documento original fica no histórico.

A criação reserva cada componente da cobrança antes da primeira chamada. Webhooks autenticados solicitam nova consulta. Apenas a consulta ao emissor atualiza o estado financeiro. O trabalho em segundo plano consulta módulos habilitados e opera somente no escopo da organização selecionada. A conciliação, um aceite e uma renovação repetidos não devem gerar novas cobranças ou novos contratos para o mesmo evento.

## Validação e reversão

Executar `COMMERCE_TEST_POSTGRES=1 FISCAL_TEST_POSTGRES=1 pnpm exec vitest run tests/unit` e o [roteiro local](../../docs/servicos-e-contratos.md). Validar a cobrança e a tributação junto aos emissores antes de autorizar o uso real. Se necessário, interromper novas adesões, revisar operações externas e desativar os módulos sem remover histórico. Manter cópia do banco antes da atualização.
