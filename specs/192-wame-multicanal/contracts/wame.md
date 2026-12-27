# Contrato de integração

## Configuração autenticada

As rotas usam a empresa da sessão, o perfil administrativo e as permissões de Configurações. Respostas privadas são servidas sem cache. Escritas usam JSON da mesma origem.

| Método e caminho | Entrada | Saída |
| --- | --- | --- |
| GET `/api/settings/wame` | Nenhuma | Resumos das instâncias da empresa |
| POST `/api/settings/wame` | `name`, `key` | Valida e salva sem ativar canais |
| PATCH `/api/settings/wame` | `id`, `channels` | Substitui a seleção revisada |
| DELETE `/api/settings/wame` | `id` | Desvincula sem excluir contatos ou cancelar serviço |
| POST `/api/settings/wame/check` | `id` | Atualiza diagnóstico sem modificar a seleção |
| POST `/api/settings/wame/webhook` | `id` | URL privada de uma instância |

Os resumos contêm apenas ID local, nome, últimos quatro caracteres, diagnóstico, canais habilitados, verificação e última entrada por canal. O log de atividades registra a consulta da URL e as alterações sem incluir a chave. Canal inválido gera 422. Bloqueio de seleção ou duplicidade gera 409. Nenhum método aceita uma empresa indicada pelo solicitante.

## Mensagens

`POST /api/webhooks/wame/<token>` recebe até 2 MiB. O servidor resolve a empresa com o token e exige `object=wame`, `official=true`, instância correspondente e `provider` habilitado. Os eventos válidos seguem para a fila interna. A fila ignora canais desativados e credenciais removidas. Mensagens de texto seguem pelo endpoint `POST /{key}/message/text` da WAME, com `provider` explícito, `to` e `text`. Falhas ambíguas exigem conferência. A integração não tenta reenviar por outra conta.

O CRM usa a janela padrão de cada canal, sem extensão de agente humano da Meta. A entrega aceita pelo provedor não comprova leitura. A progressão dos recibos respeita o histórico. Respostas reais são bloqueadas no simulador local.
