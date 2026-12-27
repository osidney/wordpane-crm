# Canais WAME no WordPane CRM

## Objetivo

Uma empresa que já usa a WAME pode atender por WhatsApp oficial, Instagram Direct, Facebook Messenger e Telegram em **Caixa de entrada**. Cada instância recebe um nome e guarda uma chave. O administrador escolhe os canais. As outras integrações continuam independentes.

## Experiência

- O painel aparece por padrão em **Configurações → Canais → WAME** para quem tem permissão de administração e acesso às conexões. Cada empresa decide se cadastra uma chave. Abrir o painel não faz chamadas ao provedor. A tela de primeiro acesso explica as autorizações necessárias. A tela de gestão mostra diagnóstico da instância, webhook, nome, sufixo da chave e quatro cartões de canal.
- Seleções ficam pendentes até a revisão. O CRM distingue canal desativado, aguardando teste, recebimento confirmado e instância bloqueada. O indicador do telefone não comprova que as redes sociais estão conectadas.
- Somente uma mensagem nova registrada no CRM confirma o canal. Status, ecos e duplicatas não confirmam o recebimento. Um endereço de configuração desatualizado requer nova escolha.
- Cada conversa usa a conexão de origem para respostas de texto, inclusive respostas dos agentes e retornos permitidos. A conexão tem permissões próprias e pode ser associada à equipe de IA. Ativar um canal não muda as configurações de autonomia da empresa.
- Contatos, etiquetas, leads, agenda, follow-up e resultados usam os registros normais da caixa. Eventos de anúncio no WhatsApp passam pela atribuição existente quando contêm a referência correspondente. O painel não cria uma base paralela.

## Limites da entrega

Mensagens individuais e texto. Os anexos recebidos aparecem por tipo e legenda disponível. Não há download do arquivo, envio de mídia, citações, botões, reações, modelos, grupos ou campanha pela WAME nesta versão. Conversas de Telegram são de bots. A autorização dos canais e a configuração do webhook ficam no painel da WAME. Só são aceitos eventos oficiais. Contratação e gestão automática de revenda ficam fora deste conector. Nenhuma credencial de parceiro deve ser inserida no CRM.

Consulte o [guia de configuração](quickstart.md), o [contrato](contracts/wame.md), a [API](https://wame.api.br/docs/api), os [webhooks](https://wame.api.br/docs/webhooks) e os [canais documentados](https://wame.api.br/llms.txt).
