# Instalação do WordPane CRM

Use o [guia de teste local](docs/teste-local.md) para experimentar a interface no computador. Os perfis do Dokploy usam imagens já publicadas do CRM e do Elo. A compilação local continua disponível para desenvolvimento.

## Compatibilidade de instalações existentes

A identidade do produto é **WordPane CRM**. Alguns nomes internos ainda identificam o banco, os volumes persistentes, o diretório de segredos e o contrato de despacho da instalação original. Preserve esses identificadores na atualização. Mudar o nome de um volume no Compose pode fazer a aplicação iniciar com um volume vazio.

Na versão 5.1.6, o processo da aplicação usa o usuário interno `wordpanecrm` e o comando `wordpanecrm-entrypoint.sh`. A imagem também aceita o comando de entrada anterior. Para o plugin MCP, siga o [guia de configuração e variáveis](docs/api-v1.md#plugin-do-claude-code).

## Imagem versionada no Dokploy

1. Escolha uma versão do WordPane CRM com publicação concluída no GitHub Actions. Para a versão `6.11.9`, confirme a disponibilidade da imagem `ghcr.io/osidney/wordpane-crm:6.11.9` antes de usar o registro. Na implantação por compilação local, use a referência exata da imagem validada no servidor.
2. Para baixar o pacote privado, cadastre no registro do Dokploy o host `ghcr.io`, o usuário autorizado no GitHub e uma credencial com acesso de leitura ao pacote. [Autenticação no GHCR](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)
3. Em um projeto existente, use a imagem escolhida no serviço `app` do Compose, com acesso ao PostgreSQL e ao volume persistente de `/data`. Mantenha o roteamento do domínio para a porta interna 3000. Configure a política de download para permitir que o Docker obtenha a versão escolhida.
4. Em uma instalação nova, crie também o PostgreSQL 16 com volume no diretório de dados. A agente opcional Elo usa o mesmo banco, no esquema `nea`. O [Compose do projeto](docker-compose.yml) mostra as referências entre os serviços. Quando o Dokploy cuidar do domínio, use seu proxy para o serviço `app`. O serviço Caddy do Compose se destina ao modo de hospedagem com domínio próprio fora do Dokploy.
5. Defina as variáveis do ambiente. No Dokploy, as entradas do painel são disponibilizadas ao Compose. O serviço precisa recebê-las por `environment` ou `env_file`. [Docker Compose no Dokploy](https://docs.dokploy.com/docs/core/docker-compose)
6. Inicie o deploy quando o ambiente estiver pronto para ativação. Confira o status da aplicação e faça o primeiro acesso pelo domínio configurado.

## Compilação do repositório

Para construir o aplicativo localmente, use o Dockerfile da raiz e o contexto `.`. No Compose de desenvolvimento (`docker-compose.yml`), a compilação do serviço `app` utiliza esse mesmo Dockerfile. A aplicação resultante usa a porta 3000, o volume `/data` e o PostgreSQL como na instalação por imagem.

O argumento de build `SOURCE_COMMIT` recebe o SHA do commit compilado. Com isso, `/api/health` permite conferir se a aplicação corresponde ao código escolhido. O comando a seguir compila a imagem manualmente em uma cópia do repositório.

```sh
docker build --build-arg SOURCE_COMMIT="$(git rev-parse HEAD)" -t wordpane-crm:teste .
```

## Distribuição com imagens do GHCR

O GitHub Actions publica `ghcr.io/osidney/wordpane-crm` e `ghcr.io/osidney/wordpane-elo` para Linux AMD64. A Área de Clientes usa `./docker-compose.dokploy-release.yml`, recebe os dois digests e configura `WORDPANE_CRM_IMAGE` e `WORDPANE_ELO_IMAGE` no formato `ghcr.io/osidney/pacote@sha256:…`. Autorize a leitura no executor do Dokploy e no serviço de migração de cada destino. Mantenha o deploy por push desligado para evitar uma atualização paralela à do piloto. Preserve os volumes e segredos existentes. Em instalações antigas sem o segundo digest, o Compose usa uma imagem de compatibilidade do Elo.

## Instalação independente com segredos por instalação

No Dokploy, vincule o repositório à branch desejada e configure `./docker-compose.dokploy-auto.yml` como caminho do Compose. Use o comando padrão do Dokploy. Publique apenas `app` na porta 3000 com Traefik e configure `APP_BASE_URL` com a origem HTTPS. Ative **Create Environment File** e indique as duas imagens já publicadas antes de solicitar o deploy.

Na primeira implantação, o serviço `secrets` gera os valores aleatórios faltantes. Os próximos deploys reutilizam os valores do volume `vocero_secrets`. Em um CRM existente, mantenha o mesmo nome de projeto e os volumes atuais, e forneça todos os segredos originais no primeiro deploy com esse Compose. Um banco existente sem os valores originais impede o início para preservar o acesso aos dados.

Inclua `vocero_secrets` no backup. Para obter o código de configuração gerado automaticamente, abra um terminal do contêiner `app` como root no Dokploy e leia apenas `SETUP_TOKEN` em `/run/wordpane-secrets/app.env`. Entregue esse código apenas ao responsável pela instalação.

## Sessões isoladas por host

Em uma instalação HTTPS, configure `CRM_STRICT_BROWSER_AUTH=true` para vincular os cookies de sessão ao host do CRM e validar a origem de alterações autenticadas. A equipe e os clientes do portal precisam entrar novamente após a ativação. Use a origem pública canônica em `APP_BASE_URL` e redirecione os domínios alternativos para ela. No celular, acesse essa mesma origem pelo navegador ou instale o PWA a partir dela.

## Dados e configuração

| Variável ou volume | Finalidade |
| --- | --- |
| `APP_BASE_URL` | URL pública em HTTPS da instalação, usada nas sessões e nos webhooks. |
| `DATABASE_URL` | URL de conexão ao banco PostgreSQL, com usuário, senha, host e nome do banco. |
| `BETTER_AUTH_SECRET` | Segredo aleatório para as sessões. |
| `ENCRYPTION_KEY` | Chave de 32 bytes em base64 que protege as credenciais armazenadas. |
| `META_WEBHOOK_VERIFY_TOKEN` | Token aleatório em hexadecimal para a verificação de webhooks. |
| `/data` | Volume persistente de anexos e imagens enviadas. |
| `BOT_API_KEY` | Chave compartilhada com o agente opcional. |
| `BRAIN_HEALTH_URL`, `BRAIN_DISPATCH_URL` | Endereços internos do agente, configurados no Compose que acompanha o projeto. |

Em uma instalação nova, `pnpm init-env --domain crm.exemplo.com` gera os segredos. A configuração completa e os parâmetros dos serviços adicionais estão em [.env.example](.env.example). Guarde os segredos no ambiente privado da instalação.

Antes de atualizar uma instância com clientes, faça backup do banco, do volume de mídia e dos valores privados de configuração. Reutilize a `ENCRYPTION_KEY` original para que as conexões salvas continuem disponíveis. Os nomes de serviços, volumes e banco de uma instalação existente devem apontar para os recursos que já guardam esses dados.

## Primeira conta pelo navegador

Antes de publicar uma instância nova no Dokploy, defina `SETUP_TOKEN` no ambiente do serviço app. Gere um código exclusivo com `openssl rand -hex 24` ou use o valor que `pnpm init-env` grava no arquivo privado `.env`. Entregue ao cliente o domínio e apenas esse código.

Ao acessar o domínio, o cliente informa seu nome, e-mail, senha e código, e conclui a instalação como proprietário. O assistente em `/instalar` fecha quando a organização é criada. Cada usuário pode acessar **Meu perfil** no menu da conta para alterar nome, e-mail e senha.

## Ativação das integrações

```dotenv
CHANNELS=whatsapp,instagram,messenger,tiktok
UAZAPI_ENABLED=true
ZERNIO_INBOX=on
ASAAS=on
```

Em **Configurações**, vincule a instância Uazapi, as contas Zernio e a conta Asaas do ambiente selecionado. Se a Uazapi usar domínio próprio, inclua seu hostname em `UAZAPI_ALLOWED_HOSTS`. No painel do Asaas, cadastre a URL do webhook mostrada pelo CRM e o mesmo token. Para conferir uma cobrança, use o sandbox, selecione a oferta no pipeline e verifique a emissão no histórico.

## Verificação e atualização

Consulte `GET /api/health`. O campo `ok` indica disponibilidade do banco, `version` identifica a versão e `mediaWritable` informa se o armazenamento local está gravável. Com `SOURCE_COMMIT` fornecido na compilação, confira também `commit` e `commitVerified`. Abra a página de login e verifique a marca WordPane. No primeiro acesso a uma instalação vazia, crie o proprietário. Nas atualizações, entre com a conta existente.

Para atualizar por imagem, fixe a nova tag no serviço de aplicação e aplique o deploy. Para atualizar pelo código, construa o novo commit pelo mesmo Dockerfile. Uma restauração integral após migrações usa a versão anterior da imagem com o backup correspondente do banco, mídia e configuração.

Para Render, Fly.io e Railway, consulte **Outras plataformas** no [README](README.md#outras-plataformas).

## Publicação e recuperação no Dokploy

O receptor SSH usa `scripts/deploy-wordpane-dokploy.py`. Atualize a cópia já instalada no servidor antes de publicar uma release que dependa deste procedimento. A configuração existente do host determina o caminho do receptor e o mantém restrito à chave de implantação.

O receptor confere se o PostgreSQL usado pela aplicação pertence ao mesmo projeto Compose. Antes de alterar a imagem, grava e valida um arquivo `.dump` em `/var/backups/wordpane-crm`. O backup é restrito ao host e fica preservado para recuperação. Defina a retenção de acordo com o espaço e a rotina de backup do servidor.

Se a imagem nova falhar na verificação de saúde, o receptor reaplica o Compose anterior e verifica a versão que voltou a responder. Confirme o estado no painel do Dokploy antes de repetir um deploy que falhou. Se houve uma alteração de esquema incompatível, interrompa as escritas e teste o backup em um banco separado antes de decidir a restauração. Restaurar a cópia de antes do deploy pode perder alterações feitas depois do backup.

Mantenha a porta da aplicação acessível somente ao proxy. O proxy que recebe a conexão externa deve sobrescrever ou normalizar os cabeçalhos de encaminhamento. Se houver uma cadeia fixa de proxies, configure `TRUST_PROXY_HOPS` com o número de endereços acrescentados por proxies confiáveis até o CRM. O padrão é um.
