# Números Salvy e WhatsApp oficial

Acesse **Configurações → WhatsApp oficial → Números Salvy** com um perfil proprietário ou administrador que possa configurar as conexões da empresa.

## Teste local

Selecione **Usar demonstração**. Dê um nome à linha, escolha o DDD 41 e confirme a simulação. O CRM mostra um número de exemplo. Essa opção é local, dispensa uma conta e não gera cobrança. A demonstração não conecta números reais à Meta.

## Conectar a empresa

1. Crie uma [chave da empresa na Salvy](https://docs.salvy.com.br/api-reference/v3/api-keys) com o escopo `phone-account:read`. Para criar linhas, inclua `phone-account:create-mobile-did`. Uma chave de organização não serve para este fluxo.
2. Informe a chave e clique em **Validar e conectar**. A chave fica criptografada no CRM. O painel só mostra os quatro últimos caracteres. As chaves de teste usam o [ambiente de teste da Salvy](https://docs.salvy.com.br/api-reference/v3/environments) e não permitem concluir o cadastro de um número real.
3. Consulte as linhas do tipo `mobile-did`. Se necessário, escolha um [DDD disponível](https://docs.salvy.com.br/api-reference/v3/area-codes/list), informe o nome e confirme o pedido. O CRM consulta a disponibilidade de novo antes do envio. Se a resposta for inconclusiva, confira o pedido no painel da Salvy antes de liberar uma nova tentativa.
4. Em produção, use **Conectar WhatsApp** na linha disponível. Complete a autorização no fluxo oficial do WhatsApp com o mesmo número. A criação do número virtual e a verificação do WhatsApp são etapas distintas. Segundo a [documentação do produto DID](https://docs.salvy.com.br/api-reference/v3/phone-accounts/create-mobile-did), a validação em um aplicativo pode iniciar a cobrança da linha.
5. Atualize a lista. O CRM compara o número da linha com o cadastro oficial ativo da empresa. Se já houver outro número na conta da Meta, confira a conexão antes de prosseguir. O CRM não troca esse número automaticamente.

**Desconectar** apaga a chave do CRM. A linha contratada, seu faturamento e o cadastro do WhatsApp são gerenciados separadamente. Para revogar a chave na origem, use o painel da Salvy.
