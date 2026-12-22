# NFS-e de serviços

## Antes de ativar

- Habilite Notas fiscais em Módulos. A gestão exige perfil autorizado para configuração e Financeiro, sem restrição de carteira. O portal exige permissão financeira do membro e filtra pelo contato autenticado.
- Confira com a contabilidade o código do serviço e os tributos aplicáveis. Confirme no emissor se a empresa e a prefeitura estão prontas. Evite habilitar duas automações para o mesmo serviço, por exemplo uma diretamente no provedor e outra no CRM.
- Comece em Homologação e mantenha a emissão automática desmarcada. No simulador local o CRM permite revisar o cadastro e bloqueia as operações externas.
- **Asaas** usa a credencial da conexão no ambiente escolhido. Configure serviço municipal, retenção e alíquotas. Em campos extras, informe somente atributos do objeto de impostos aplicáveis à sua conta. Uma nota avulsa sem cobrança exige um único pagador vinculado ao contato.
- **Notaas** usa chave própria e padrões tributários do projeto. Cadastre o código nacional de seis dígitos e complete os dados de faturamento do contato. A homologação usa `dryRun` para validar sem gerar documento fiscal e requer chave própria para este ambiente. Confira o ambiente do projeto antes de configurar produção.

## Operação

1. Em **Nova nota fiscal**, escolha uma cobrança recebida ou informe contato, descrição e valor para uma nota independente. Prefira sempre vincular a cobrança existente. Os rascunhos manuais independentes são registros distintos.
2. Revise o rascunho. **Conferir dados locais** não consulta o emissor. Se alterou os parâmetros após criar o rascunho, confira o código e o serviço antes de aplicar a configuração atual.
3. Na emissão automática de contratos, o processamento verifica pagamento, regra do serviço e situação do contrato. Se a configuração geral não autoriza emissão automática, o serviço exige revisão ou o provedor diverge, a nota fica para revisão. A regra manual exige escolher a cobrança.
4. Em **Histórico**, consulte a situação. O processamento em segundo plano atualiza operações pendentes com identificador remoto. Se a emissão ficar sem confirmação, confira a referência no emissor antes de qualquer nova operação. O CRM bloqueia reenvio automático diante dessa incerteza.
5. Para cancelar uma nota autorizada, informe a justificativa e confirme. O resultado depende do emissor. Uma solicitação em análise ainda não comprova cancelamento.

No portal, somente notas de produção autorizadas, em cancelamento ou canceladas ficam disponíveis. Os documentos dependem da disponibilidade no provedor. O Notaas também permite consulta autenticada quando não há URL em cache.

## Teste isolado

Com a imagem local `postgres:16-alpine`, execute `FISCAL_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/fiscal*.test.ts`. O teste usa PostgreSQL temporário e respostas de rede simuladas. Ele não homologa certificado, prefeitura, tributos ou credenciais reais.

Referências técnicas do [Asaas](https://docs.asaas.com/docs/emitindo-notas-fiscais-de-servico) e do [Notaas](https://docs.notaas.com.br/endpoints).
