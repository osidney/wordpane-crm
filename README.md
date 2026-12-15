# WordPane CRM

O WordPane CRM reúne atendimento por WhatsApp, conversas de redes sociais, contatos e ofertas em um pipeline de vendas. A interface vem em português do Brasil. Cada organização pode personalizar a aparência e conectar suas próprias contas de atendimento e cobrança.

## Teste local

Use o [guia de teste local](docs/teste-local.md) para iniciar o CRM e o PostgreSQL no seu computador, abrir a interface e testar uma atualização com dados separados da produção.

## Atendimento e cobrança

- **WhatsApp.** Em **Configurações → WhatsApp**, conecte uma instância Uazapi e faça o pareamento por QR Code, ou configure a Cloud API da Meta. Com a Uazapi, a equipe pode enviar mídia, botões e carrosséis.
- **Redes sociais.** Instagram, Messenger e TikTok têm conectores próprios. Em **Configurações → Zernio**, a equipe pode vincular outras contas com acesso à API de mensagens e responder em texto.
- **Cobranças.** Em **Configurações → Cobranças (Asaas)**, selecione o ambiente, informe a chave da conta e configure o webhook apresentado pelo CRM. Abra **Cobranças da oferta** no pipeline, confira o valor em reais, a descrição, o vencimento, o pagador e a forma de pagamento. A confirmação em produção emite a fatura. Pela Uazapi, a cobrança leva um botão que abre a página do Asaas. O histórico da oferta acompanha o envio e a situação do pagamento. Em Sandbox, a emissão é de teste e o envio pelo WhatsApp fica desativado.
- **Equipe e IA.** A caixa de entrada permite atendimento humano, atribuição de conversas e respostas rápidas. Para usar um agente, configure a conexão em **Configurações** e teste suas respostas no Laboratório.

Os detalhes das integrações e suas variáveis estão na [especificação da edição](specs/083-integracoes-wordpane/spec.md). As configurações de agenda e de atribuição de anúncios têm guias próprios. [Agenda](docs/agenda-conectores.md) · [Anúncios](docs/atribucion-capi.md)

[Roteiro oficial dos agentes e critérios de homologação](docs/agentes/README.md)

## Instalação

A aplicação usa Node.js, Next.js e PostgreSQL 16. A imagem Docker escuta na porta interna 3000, grava mídia em `/data` e aplica as migrações ao iniciar. O domínio definido em `APP_BASE_URL` é usado nas sessões e nos webhooks.

### Dokploy

Em um projeto com PostgreSQL e dados existentes, utilize o serviço de aplicação e seus volumes atuais. O GitHub Actions compila a imagem ao publicar uma tag de versão do projeto. O Dokploy pode consumir essa imagem pelo GitHub Container Registry (GHCR), com uma credencial de leitura para pacotes privados, ou compilar o Dockerfile do repositório. O [guia de instalação](INSTALL-IA.md) descreve os dois métodos, as variáveis e a conferência do primeiro acesso.

### Docker Compose com domínio próprio

Com Docker Compose, Node.js 22.13 ou superior e o pnpm indicado em `package.json` (ative com `corepack enable`; um pnpm antigo não lê o `pnpm-workspace.yaml`), execute os comandos na raiz do projeto. Troque o domínio do exemplo por um domínio apontado para o servidor. Neste modo, o Caddy precisa das portas 80 e 443.

```sh
pnpm install --frozen-lockfile
pnpm init-env --domain crm.exemplo.com
docker compose build app
docker compose up -d
docker compose ps
curl --fail https://crm.exemplo.com/api/health
```

O instalador gera `.env` com permissões restritas. No primeiro acesso, crie a conta do proprietário. Para usar as integrações, ative as opções correspondentes em `.env` e reaplique o Compose. As chaves dos provedores são cadastradas na interface.

### Outras plataformas

Há modelos para [Render](render.yaml), [Fly.io](fly.toml) e [Railway](railway.toml). Ajuste os nomes da instalação, as credenciais de acesso ao repositório ou registro, o armazenamento e as variáveis conforme o provedor. Ao atualizar uma instalação existente, preserve o vínculo com os serviços, volumes e banco já criados.

## Desenvolvimento

Consulte os comandos em [package.json](package.json) e as variáveis em [.env.example](.env.example). Os comandos a seguir verificam uma alteração.

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

O histórico desta distribuição e das versões de origem está no [changelog](CHANGELOG.md). O WordPane CRM deriva do Vocero CRM, de Kevin Belier, distribuído sob a licença MIT. [Projeto de origem](https://github.com/kevinrivm/vocero-crm) · [Licença](LICENSE)
