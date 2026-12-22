# Serviços e contratos no WordPane CRM

## Configuração

1. Abra **Configurações → Módulos**. Ative **Serviços e contratos** e confira o **Portal do cliente**. Para notas fiscais, há um módulo independente. A gestão exige acesso de configuração e escrita no Financeiro, sem restrição de carteira.
2. Em **Serviços e planos**, prepare o modelo de contrato e use a lista de variáveis do editor. Confira os dados da empresa e do contato. Revise as condições com o responsável pela contratação antes de publicar o plano.
3. Configure preço, desconto, taxa de implantação, ciclo, vigência, permanência mínima e regras de cancelamento. O preço armazenado já considera o desconto. O período de teste faz parte da vigência e adia o primeiro vencimento do serviço. A implantação, se prevista, é um lançamento separado. O pagamento não instala aplicativos nem provisiona infraestrutura externa.
4. Escolha contratação direta, aprovação ou orçamento. Planos em rascunho não aparecem no portal. Agentes com acesso a catálogo e ofertas podem apresentar os planos publicados na conversa e direcionar ao portal. Nunca aceitam contratos pelo cliente.
5. Para um serviço preexistente, selecione **Contratos → Novo contrato**, o contato e o serviço da conta externa vinculada. Confirme se o vínculo de conta está correto. O pedido original não é alterado e fica fora da geração automática de cobranças. Um aditivo mantém o vínculo com o contrato anterior e exige novo aceite.

## Experiência do cliente

O gestor entra no portal e escolhe o plano em **Catálogo**. A contratação direta disponibiliza o contrato para revisão. Os demais modos passam pela equipe antes de liberar o documento. O gestor confirma separadamente a leitura e as condições de permanência. O registro guarda versão, identidade, data, resumo criptográfico e evidências da sessão. O PDF registra o aceite eletrônico e não tem certificado ICP-Brasil.

O perfil financeiro pode consultar documentos e pagamentos. O perfil de suporte não recebe acesso financeiro. Pedidos de mudança e cancelamento abrem solicitações para a equipe. O pedido por si só não altera a prestação, a cobrança ou as notas.

## Operação financeira

- Em **Contratos → Cobranças e lembretes**, confira o ambiente e o cadastro do pagador. A autorização em lote vale para novos aceites. Para um contrato anterior, autorize a geração individual. Não combine essa automação com outra cobrança do mesmo serviço.
- Se a resposta ficar incerta, use **Consultar Asaas**. O CRM reutiliza a referência do pedido. Não crie outro contrato como tentativa de reenvio. Se a referência não puder ser reconciliada, confira o painel do Asaas.
- A opção de ativação automática altera o estado interno após a confirmação do pagamento em produção, respeitando o início da vigência e a implantação. Para liberar acesso antecipado durante teste, use a ativação manual e a tarefa da equipe. O período de teste não libera recursos externos por si mesmo.
- A assinatura tem limite de vigência. Ao cancelar ou encerrar antecipadamente, confirme também o encerramento da assinatura no painel financeiro e confira as parcelas e documentos anteriores. Não há estorno ou cancelamento fiscal automático.
- Tarefas de preparação e lembretes exigem o módulo Tarefas e um proprietário ativo. A renovação programada prepara uma nova proposta trinta dias antes do fim, sem repetir implantação ou teste. Um novo aceite é necessário.
- Selecione o emissor e a regra fiscal do plano. O modo por prestação também exige pagamento confirmado, além do serviço ativo. Consulte [Notas fiscais](./notas-fiscais.md) antes de habilitar a emissão.
- Desativar um módulo não apaga seu histórico nem encerra operações externas. Reconfira preferências e autorizações ao reativar.

## Teste local

Use o simulador em 127.0.0.1 na porta 3220. O script `scripts/local/testar-comercio.mjs` espera as variáveis de administrador de teste e Docker local. Ele cria um contato fictício e uma sessão temporária no portal, bloqueia navegação externa e limpa as amostras ao terminar. Acesse o portal com uma conta autorizada para validar o envio de código separadamente. O simulador bloqueia emissão e cobrança externas dos novos módulos.
