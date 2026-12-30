# Modelo de dados de e-mail marketing

Todas as relações de domínio carregam `organization_id`. Os nomes abaixo usam o prefixo `email_marketing_`. As contas, os contatos, as etiquetas, as negociações e as tarefas continuam nas tabelas do CRM.

## 0251 · Entrega e métricas

| Tabela | Conteúdo e invariantes |
| --- | --- |
| `settings` | Uma linha por empresa. Identidade, ativação, limite diário, intervalo por endereço, seletor DKIM, transporte exclusivo cifrado e hash único da chave de eventos |
| `templates` | Blocos validados em JSON, autor e tipo `block` ou `template`. A exclusão verifica antes se o modelo está ligado a jornadas |
| `campaigns` | Especificação, autor, revisão, identidade confirmada, horário, estado anterior à pausa e decisão A/B/C. A referência de jornada identifica o fluxo e sua versão dentro da empresa |
| `jobs` | Envio individual com contato, nome e endereço confirmados, variante 0 a 2, indicação de amostra, token público único e datas dos eventos. A chave estrangeira da campanha inclui a empresa |
| `clicks` | Ocorrências de clique ligadas ao envio e à empresa. A URL e o instante permitem comparar links, aplicar a janela da jornada e atribuir vendas |

A confirmação troca o estado de `draft` para `scheduled` e cria os envios na mesma transação. O processamento usa `running` ou `testing`. Os destinatários fora da amostra permanecem em `held` até a escolha. O estado `review` exige decisão humana. A fila manual pode atingir `paused` ou `completed`. A campanha de uma automação usa `journey`.

A reserva por empresa move `pending` para `sending` antes de chamar o SMTP. O resultado pode ser `sent`, `failed`, `skipped`, `bounce`, `complaint` ou `unknown`. O aceite e a confirmação externa de entrega têm datas separadas. O índice parcial impede duplicar o mesmo endereço em uma campanha manual. Para automações, a chave única é a execução da jornada na empresa.

## 0252 · Contatos e permissões de envio

- `lists` guarda o nome e o predicado de segmentação. O nome é único por empresa, ignorando maiúsculas. O diretório é consultado até a confirmação do envio.
- `consents` liga empresa, contato e hash do endereço normalizado. Guarda origem cifrada da evidência, data da autorização, responsável e instante do registro.
- `suppressions` registra o hash do endereço na empresa e a causa `unsubscribe`, `bounce` ou `complaint`. O bloqueio prevalece sobre autorizações, independe do contato e sobrevive à exclusão e à reimportação dele.

## 0253 · Jornadas

- `journeys` guarda autor, configuração, ativação, versão do fluxo e revisão para controle concorrente. Pausar preserva as esperas. Editar e salvar encerra execuções pendentes da versão anterior.
- `journey_runs` identifica contato, versão, envio, tentativas, próxima avaliação e estado `queued`, `waiting`, `done`, `skipped` ou `error`. A opção de entrada única considera execuções anteriores, exceto as ignoradas ou com erro.
- O gatilho em `crm_label_history` observa novas aplicações para contatos ativos. Ignora remoções, fusões e etiquetas aplicadas pela própria automação de e-mail. O processamento verifica novamente acesso, etiqueta e elegibilidade.

## Relações comerciais

O último clique do contato nos sete dias anteriores à primeira vitória confiável atribui a venda se a negociação permanecer ganha. Para outras negociações a referência é a criação. O cálculo compara campanhas antes de filtrar os resultados. Exclui registros removidos do funil e contatos de teste. A soma usa a moeda da empresa. A tarefa da jornada referencia o contato e, quando houver uma única negociação aberta e ativa do serviço escolhido, também essa negociação.
