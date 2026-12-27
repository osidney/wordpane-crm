# Integrações da edição WordPane

A interface usa português do Brasil e os componentes visuais do WordPane CRM. As integrações são opcionais e cada organização administra suas próprias credenciais. As chaves ficam cifradas no banco e os provedores são consultados pelo servidor.

## WhatsApp

Com `UAZAPI_ENABLED=true`, o administrador pode configurar uma instância em Configurações → WhatsApp, registrar o webhook e parear o número. O atendimento usa um provedor de WhatsApp por organização. Texto, anexos, botões e carrosséis usam os recursos suportados pela instância. O envio pela Cloud API da Meta continua disponível para organizações conectadas à Meta.

## Redes sociais

Com `CHANNELS=whatsapp,instagram,messenger,tiktok`, as abas dos canais permitem conectar Instagram, Messenger e TikTok ao atendimento integrado. Em Configurações → Zernio, `ZERNIO_INBOX=on` permite descobrir outras contas vinculadas à chave. A administração precisa selecionar cada conta e o CRM confirma o acesso à API de conversas antes de salvá-la. Novas redes que implementam a mesma API de mensagens podem ser consultadas e respondidas em texto na caixa de conversas do Zernio. Funcionalidades exclusivas de uma rede exigem suporte específico. As conversas adicionais são consultadas sob demanda no Zernio.

## Cobranças

Com `ASAAS=on`, responsáveis pela administração podem configurar o ambiente e a credencial, escolher uma oferta com contato de WhatsApp, confirmar os dados do pagador, o valor em reais, a descrição do serviço, a forma de pagamento e o vencimento. Na confirmação, a Uazapi envia uma única mensagem com os dados da oferta e o botão de URL **Pagar agora**, que abre a fatura do Asaas. Pela API oficial da Meta, o link acompanha o texto. Uma oferta com telefone pode iniciar a conversa pela Uazapi no primeiro envio. A revisão mostra como o botão aparecerá, inclusive no sandbox, onde o envio ao cliente fica desativado. O histórico da oferta recebe o estado da cobrança. A autenticação do webhook, o isolamento entre organizações e ambientes e a reconciliação de respostas inconclusivas integram o fluxo. O ambiente sandbox permite testar a emissão antes de usar credenciais de produção.
