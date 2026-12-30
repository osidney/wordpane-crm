# NFS-e de serviços

## Antes de ativar

- Habilite Notas fiscais em Módulos. A gestão exige perfil autorizado para configuração e Financeiro, sem restrição de carteira. O portal exige permissão financeira do membro e filtra pelo contato autenticado.
- Confira com a contabilidade o código do serviço e os tributos aplicáveis. Confirme no emissor se a empresa e a prefeitura estão prontas. Evite habilitar duas automações para o mesmo serviço, por exemplo uma diretamente no provedor e outra no CRM.
- Comece em Homologação e mantenha a emissão automática desmarcada. No simulador local o CRM permite revisar o cadastro e bloqueia as operações externas.
- **Asaas** usa a credencial da conexão no ambiente escolhido. Configure serviço municipal, retenção e alíquotas. Em campos extras, informe somente atributos do objeto de impostos aplicáveis à sua conta. Uma nota avulsa sem cobrança exige um único pagador vinculado ao contato.
- **Notaas** usa chave própria e padrões tributários do projeto. Cadastre o código nacional de seis dígitos e complete os dados de faturamento do contato. A homologação usa `dryRun` para validar sem gerar documento fiscal e requer chave própria para este ambiente. Confira o ambiente do projeto antes de configurar produção.

## Emissor Nacional com A1

O conector atende prestação nacional de serviço pelo próprio CNPJ, MEI ou Simples Nacional com recolhimento integral no regime, ISS no município do prestador e sem retenções. Use um serviço cuja tributação tenha sido conferida com a contabilidade. A emissão depende da disponibilidade do Emissor Nacional para a empresa e o município. Serviços com dados específicos de obra ou evento, exportação, regimes especiais, procuração, mercadorias (NF-e e NFC-e) e importação de documentos recebidos ficam fora deste fluxo.

### Configurar e validar

1. Em **Configurações → Módulos → Notas fiscais de serviço**, ative o módulo e abra **Configurar notas fiscais**. Na tela de notas, use **Mais opções → Configuração fiscal**.
2. Como proprietário, escolha **Emissor Nacional**. Revise CNPJ, município e inscrição municipal, se exigida. Selecione o regime, o serviço, o código nacional de seis dígitos e os campos de tributação aplicáveis.
3. Em uma instalação segura com HTTPS, carregue o A1 do CNPJ em arquivo PFX ou P12 de até 256 KB e informe a senha. O CRM usa a senha para abrir o pacote e guarda a chave privada e a cadeia de certificados criptografadas por empresa. Proteja o servidor e as cópias do banco. Guarde a chave de criptografia separadamente. Nunca compartilhe o A1 ou a senha por mensagem.
4. Reserve uma série exclusiva de declarações de prestação de serviços (DPS) para o CRM. Se necessário, informe o próximo número livre em cada ambiente. A sequência é independente por CNPJ, série e ambiente. O sistema bloqueia retrocessos na numeração.
5. Salve em **Homologação**. Preencha o cadastro de cobrança de um contato de teste, crie uma nota avulsa com competência correta e confira os dados. Solicite a emissão de teste e aguarde a situação **Autorizada**. Somente a resposta do ambiente oficial de testes libera produção. A conferência local não transmite a declaração.
6. Volte à configuração, selecione **Produção**, confirme e salve. Trocas do certificado, do emitente ou das condições tributárias exigem nova homologação. Remover o certificado pausa a emissão nacional e preserva os documentos já autorizados.

### Escolher o modo dos contratos

- **Manual** permite escolher a cobrança recebida ou criar uma nota avulsa.
- **Supervisionado** prepara rascunhos dos contratos elegíveis. A equipe confirma cada emissão.
- **Automático** está disponível em produção para contratos que usam o Emissor Nacional, com código compatível e sem revisão obrigatória. A regra do serviço e o pagamento precisam estar confirmados. Pagamentos anteriores à ativação, do mesmo dia ou sem data confiável entram para revisão. Confira a competência antes de ativar a rotina. A criação automática usa a data da preparação pelo CRM.

Após um envio inconclusivo, o CRM consulta a mesma DPS sem repetir o envio. Em caso de rejeição, corrija o cadastro e reabra o rascunho. A substituição usa uma nova DPS vinculada e mantém a original no histórico. A autorização ou o cancelamento depende da SEFIN e das condições locais.

### Documentos e comunicação

- O XML armazenado é o documento original retornado pela SEFIN. O resumo em PDF serve para conferência. Obtenha o DANFSe na [consulta oficial](https://www.nfse.gov.br/ConsultaPublica/).
- No detalhe da nota nacional autorizada em produção, copie o link ou prepare um rascunho na conversa individual do cliente. Revise antes de enviar. O CRM preserva o rascunho anterior, se houver.
- O CSV respeita o ambiente e os filtros do histórico. Importe os campos de chave e DPS como texto na planilha para conservar todos os dígitos.

Consulte os [endereços dos ambientes oficiais](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/apis-prod-restrita-e-producao) e a [documentação técnica do Sistema Nacional](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual).

## Operação

1. Em **Nova nota fiscal**, escolha uma cobrança recebida ou informe contato, descrição e valor para uma nota independente. Prefira sempre vincular a cobrança existente. Os rascunhos manuais independentes são registros distintos.
2. Revise o rascunho. **Conferir dados locais** não consulta o emissor. Se alterou os parâmetros após criar o rascunho, confira o código e o serviço antes de aplicar a configuração atual.
3. Na emissão automática de contratos, o processamento verifica pagamento, regra do serviço e situação do contrato. Se a configuração geral não autoriza emissão automática, o serviço exige revisão ou o provedor diverge, a nota fica para revisão. A regra manual exige escolher a cobrança.
4. Em **Histórico**, consulte a situação. O processamento em segundo plano atualiza operações pendentes com identificador remoto. Se a emissão ficar sem confirmação, confira a referência no emissor antes de qualquer nova operação. O CRM bloqueia reenvio automático diante dessa incerteza.
5. Para cancelar uma nota autorizada, informe a justificativa e confirme. O resultado depende do emissor. Uma solicitação em análise ainda não comprova cancelamento.

No portal, somente notas de produção autorizadas, substituídas, em cancelamento ou canceladas ficam disponíveis. Os documentos dependem da disponibilidade no provedor. O Notaas também permite consulta autenticada quando não há URL em cache.

## Teste isolado

Com a imagem local `postgres:16-alpine`, execute `FISCAL_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/fiscal*.test.ts`. O teste usa PostgreSQL temporário e respostas de rede simuladas. Ele não homologa certificado, prefeitura, tributos ou credenciais reais.

Referências técnicas do [Asaas](https://docs.asaas.com/docs/emitindo-notas-fiscais-de-servico) e do [Notaas](https://docs.notaas.com.br/endpoints).
