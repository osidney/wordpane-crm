# E-mail marketing no WordPane CRM

Em **Configurações → Módulos**, escolha **E-mail marketing** e ative o módulo para a empresa atual. Confira o remetente, o SMTP e o DNS na tela de configuração. Você também pode abrir **Marketing → E-mail marketing** no menu ou buscar o módulo pelo nome. A equipe monta listas a partir dos contatos do CRM, prepara campanhas, acompanha interações e identifica negociações e vendas relacionadas.

Para conhecer o fluxo sem disparar uma campanha, prepare um rascunho e use a prévia e as simulações. **Enviar teste usa o SMTP de verdade** e envia uma mensagem apenas ao endereço cadastrado do usuário conectado.

## Acesso e preparação

| Atividade | Acesso necessário |
| --- | --- |
| Consultar campanhas e público | Visualizar E-mail marketing, operar Contatos e ter acesso sem restrição de conversas ou conexões |
| Criar campanhas, listas e modelos | Operar E-mail marketing e ter permissão de criação. Para alterar depois do primeiro salvamento, habilite também a edição |
| Editar rascunhos, listas e autorizações | Operar E-mail marketing e ter permissão de edição |
| Enviar teste, agendar, pausar ou retomar | Operar E-mail marketing e ter permissão de envio |
| Consultar métricas e histórico | Permissão de análise, inclusive para perfis de leitura |
| Configurar remetente, consultar DNS e gerar a chave de eventos | Operar E-mail marketing e Configurações |
| Ver atribuição comercial e usar Compras como critério de teste | Analisar e-mail marketing e consultar Resultados e Funis de vendas |
| Gerenciar automações | Editar e enviar campanhas de e-mail, operar Tarefas e consultar Funis de vendas. Ative o módulo Tarefas na empresa |

Se uma opção estiver ausente, confira o perfil na empresa atual. O CRM verifica novamente as permissões de quem lançou a campanha e a autorização do contato antes de enviar.

### Pausa e reativação

Ao desativar o módulo, o CRM oculta o menu, desliga o envio e pausa as campanhas e automações. Os rascunhos, listas, modelos, autorizações, histórico e fila permanecem salvos. Os links de descadastro já enviados continuam válidos. Mensagens já aceitas pelo servidor de e-mail ainda podem chegar.

Ao reativar, confira o remetente, habilite o envio e retome as campanhas e automações que desejar. Na atualização da versão 6.11.1, a migração 0259 ativa o módulo para empresas que já tinham dados dele e mantém as permissões personalizadas compatíveis.

### Remetente e domínio

1. Em **Configurações de e-mail marketing**, informe o nome que aparecerá na caixa de entrada e, se necessário, um endereço de resposta.
2. Escolha **Usar o SMTP do CRM** para aproveitar o servidor já habilitado, ou configure um SMTP exclusivo para marketing. Nesse caso, informe servidor, porta, segurança, remetente e credenciais conforme o provedor. São comuns TLS na porta 465 e STARTTLS na 587.
3. Ajuste o limite diário e o intervalo por endereço. Deixe **Habilitar envio de campanhas** desmarcado durante a preparação. Clique em **Salvar ajustes**.
4. Reabra as configurações e confira o DNS do remetente salvo. Use o seletor DKIM informado pelo provedor. A consulta verifica a presença dos registros SPF, DKIM e DMARC. Confira também os resultados de autenticação nos cabeçalhos da mensagem de teste recebida.
5. Ao editar outras preferências, mantenha o SMTP exclusivo para preservar suas credenciais. Voltar ao SMTP do CRM substitui a configuração exclusiva de marketing. A configuração transacional do CRM permanece independente.

## Formar um público autorizado

1. Em **Público**, abra o registro de um contato com e-mail válido. Em **Contatos**, abra a ficha e selecione a aba **CRM** para consultar o histórico e gerenciar a autorização em **E-mail marketing**.
2. Clique em **Registrar autorização** somente se houver evidência de que a pessoa aceita e-mails de marketing. Informe origem e data, confirme e salve. A autorização é específica para o contato e o endereço atual na empresa. Consentimento para WhatsApp, compra ou inclusão em uma lista não conferem essa autorização.
3. Escolha uma lista ou combine até cinco condições sobre etiquetas, quantidade de compras, tempo desde a última compra e estado. Use **todas** para exigir a combinação ou **qualquer** para aceitar uma das condições. Por exemplo, combine a etiqueta “Clientes da loja” com a UF “RS” para uma campanha regional.
4. Confira na prévia os contatos elegíveis e as exclusões. Busca e abas da prévia servem para inspeção. Para limitar o envio, salve as condições da lista dinâmica e escolha essa lista na campanha.

A lista é recalculada até a confirmação. Editá-la afeta os rascunhos que a utilizam. Ao confirmar um envio imediato ou agendado, o CRM fixa os destinatários e elimina repetições do mesmo endereço, ignorando espaços externos e diferenças de maiúsculas. Novos contatos que passarem a cumprir os critérios depois da confirmação ficam para outra campanha.

Endereços inválidos, contatos sem autorização e etiquetas que bloqueiam campanhas impedem o envio. Trocar o endereço exige uma autorização para o novo e-mail. Use **Descadastrar** ou **Bloquear endereço** para interromper campanhas. O próprio destinatário pode cancelar a inscrição no rodapé. Mensagens transacionais de acesso continuam disponíveis. Descadastro, bloqueio, devolução permanente e reclamação impedem novas campanhas para aquele endereço em toda a empresa, inclusive em outras listas e cadastros duplicados.

## Preparar a primeira campanha

1. Em **Campanhas**, crie uma campanha, dê um nome interno e selecione o público. Escreva o assunto e o texto de prévia que acompanha o assunto na caixa de entrada.
2. Em **Modelos**, escolha uma base ou comece no **Editor**. Arraste ou clique para incluir blocos, ajuste a ordem e edite textos, imagens, botões e links. Salve blocos reutilizáveis ou o e-mail completo como modelo. Um modelo vinculado a uma automação só pode ser excluído depois de desvinculado.
3. Use `{{primeiro_nome}}` e `{{nome}}` para o destinatário. No corpo, `{{empresa}}` usa o nome configurado do remetente. Troque os links e textos de demonstração, inclua descrições nas imagens e confira as prévias de computador e celular.
4. Salve o rascunho. Faça um envio de teste para você e confira a mensagem com o prefixo `[TESTE]`. Esse teste não gera métricas de campanha nem um descadastro real.
5. Em **Teste A/B/C**, mantenha uma versão única ou configure a comparação abaixo. Antes do primeiro disparo, habilite os envios nas configurações e salve.
6. Revise remetente, público, quantidade, conteúdo e horário. Escolha **Agora** ou agende para uma data futura no horário de Brasília. Se o público ou os ajustes mudarem durante a revisão, atualize a conferência e confirme novamente.

**Pausar** interrompe novos envios da campanha. Uma mensagem em trânsito ainda pode chegar. **Retomar** continua a fila existente. Para preparar outra edição, duplique a campanha e revise a cópia como novo rascunho.

### Comparar versões A, B e C

Escolha três assuntos distintos com o mesmo conteúdo ou três conteúdos distintos com o mesmo assunto. Selecione **Cliques únicos**, **Aberturas estimadas** ou **Compras**. Para cliques e compras, inclua um link rastreável em cada versão.

- A amostra pode corresponder a 3% até 90% do público. O CRM sorteia três grupos iguais, arredondando o tamanho de cada grupo para baixo. Cada endereço participa de um único grupo.
- Com 3.000 endereços e amostra de 30%, cada versão vai para 300 pessoas. As outras 2.100 aguardam a escolha da vencedora.
- A janela de 4, 12, 24, 48 ou 72 horas começa quando termina o processamento dos envios da amostra. A simulação permite avaliar a distribuição sem enviar.
- Para escolha automática, cada versão precisa de pelo menos 100 aceites e uma versão precisa obter a maior taxa isolada, acima de zero. A taxa divide o resultado escolhido pelos aceites da versão. Amostra insuficiente, empate ou todos os resultados zerados deixam a campanha em **Escolher versão**.
- Na escolha manual, compare os resultados antes de liberar o restante. A escolha automática é uma regra operacional e não mede significância estatística.

## Automatizar o acompanhamento

Em **Automações**, monte uma jornada para uma nova aplicação de etiqueta. Por exemplo, use “Interesse em site” na entrada, envie um modelo com o link do portfólio e aguarde dois dias.

1. Selecione a etiqueta de entrada, defina se o contato pode entrar apenas uma vez e escolha um modelo salvo com assunto e link válido.
2. Defina a espera de 6 horas, 1, 2, 3 ou 7 dias a partir do envio. Observe qualquer link do conteúdo ou um link específico.
3. Para quem clicar dentro da janela, configure título, responsável e prazo da tarefa. O prazo pode ser hoje ou em até três dias úteis. Escolha uma pessoa, o responsável do contato ou o da negociação de um serviço.
4. Se houver uma única negociação aberta e ativa para o serviço escolhido, a tarefa será vinculada também a ela. Se houver várias ou nenhuma, a tarefa pede revisão do vínculo. Na ausência de responsável identificado, o fluxo tenta atribuir ao autor, respeitando os acessos.
5. Para quem não clicar, escolha outra etiqueta disponível para automações. O descadastro ou a perda da autorização interrompem o acompanhamento. Simule os três cenários, salve, ative e confira o histórico.

A ativação vale para novas aplicações da etiqueta. Contatos que já a possuíam não entram retroativamente. A etiqueta aplicada pelo próprio fluxo de e-mail não dispara uma sequência de outras jornadas. Pausar preserva as esperas. Editar e salvar a jornada pausada cria outra versão e encerra as execuções pendentes da versão anterior.

## Ler os resultados

Em **Resultados**, selecione a campanha, compare versões, consulte os links e abra o histórico por destinatário para investigar falhas, exclusões e envios sem confirmação.

| Indicador | Interpretação |
| --- | --- |
| Aceites | O servidor SMTP aceitou a mensagem. A entrega ao destinatário ainda depende do provedor |
| Entregas | O provedor confirmou a entrega por evento. Sem essa integração, a contagem pode ficar zerada |
| Aberturas estimadas | Dependem da imagem de rastreamento. Bloqueio de imagens e carregamento automático afetam o indicador |
| Cliques únicos | Contam mensagens com clique. A análise por link ajuda a identificar interesse. Verificadores automáticos também podem abrir links |
| Compras e receita | Usam negociações ganhas atribuídas no CRM. Somente valores na moeda da empresa entram na soma, sem conversão cambial |

Para cada negociação, o CRM considera o último clique do contato entre as campanhas nos sete dias anteriores à primeira vitória registrada com data confiável. A venda precisa continuar ganha. Para uma negociação sem vitória reconhecida, a referência é a criação. A mesma negociação recebe crédito uma vez, mas o mesmo contato pode ter vários serviços. Registros removidos do funil e contatos de teste ficam de fora. A atribuição indica uma associação comercial.

## Operação técnica e eventos do provedor

A instalação precisa das migrações de e-mail marketing, público e jornadas aplicadas no PostgreSQL, do processo do CRM em execução e de saída para o SMTP. Defina `APP_BASE_URL` com a origem pública HTTPS da instalação. Preserve os segredos de autenticação e criptografia do CRM entre atualizações. Verifique se o proxy permite acesso externo às imagens em `/api/email-marketing/assets?id=<uuid>` e aos links em `/api/email-marketing/t/<token>`. Esses links contêm identificadores individuais e atendem ao rastreamento e descadastro. Evite compartilhá-los em tickets ou registros de diagnóstico.

### Integrar o callback

1. Depois de salvar o remetente, abra **Eventos do provedor** nas configurações. Gere a chave e guarde-a em um cofre de segredos. O valor completo aparece uma única vez. Substituir a chave invalida a anterior imediatamente.
2. Configure o provedor ou um adaptador para recuperar o UUID do cabeçalho `X-WordPane-Delivery` da mensagem real. Esse identificador corresponde a um envio individual. Preserve a relação com o identificador do provedor se ele usar outro formato.
3. Valide a autenticidade do evento recebido do provedor e converta o conteúdo para o contrato abaixo. Use a chave da empresa correta exclusivamente no servidor. O exemplo usa um domínio e um UUID fictícios.

```http
POST /api/email-marketing/events HTTP/1.1
Host: crm.exemplo.com
Authorization: Bearer <chave-de-eventos>
Content-Type: application/json

{"id":"ee94697a-081a-47da-8bc7-b80dafc67ac0","event":"delivered"}
```

| `event` | Efeito |
| --- | --- |
| `delivered` | Registra a confirmação de entrega |
| `bounce` | Bloqueia o endereço para campanhas futuras. Mapeie apenas devoluções permanentes |
| `complaint` | Registra a reclamação e bloqueia o endereço |
| `unsubscribe` | Registra o descadastro e bloqueia o endereço |

O endpoint devolve `200` com `{"ok":true}` no sucesso, `401` para chave ausente ou inválida, `422` para corpo inválido e `404` quando o envio não pertence à empresa ou não está em estado compatível. Eventos de entrega posteriores não removem bloqueios. Sem um provedor compatível ou adaptador, o CRM continua recebendo os próprios cliques e descadastros, mas não recebe as confirmações externas.

### Limites e diagnóstico

- O limite diário por empresa vai de 1 a 100.000 envios, com padrão de 1.000 e virada do dia em Brasília. Atingido o teto, a fila aguarda. Ajuste esse número à cota do provedor.
- O intervalo mínimo por endereço vai de 0 a 365 dias, com padrão de 3. Um envio barrado pelo intervalo é ignorado naquela execução. Campanhas e automações compartilham esses controles.
- O processo interno verifica empresas habilitadas a cada 10 segundos e tenta processar até 25 envios por empresa por ciclo. A duração depende do SMTP. Desabilitar os envios interrompe o processamento. Antes de reativar, confira campanhas agendadas e jornadas pendentes.
- Se a fila parar, confira o processo do CRM, a ativação, o teto diário e o endereço de envio. Ao trocar o endereço de remetente, campanhas e jornadas vinculadas ao anterior podem ficar pausadas. Restaure o endereço original para retomá-las ou revise uma cópia da campanha ou nova versão da jornada. Confira os destinatários já atendidos para evitar repetir mensagens.
- Imagens enviadas ao editor devem estar em JPEG, PNG ou WebP, com até 5 MB. Há um limite de 16 uploads por minuto por empresa. Consultas DNS e testes têm limites separados de 10 por minuto por empresa.
- Se houver envio sem confirmação, consulte primeiro o provedor. O CRM evita repetir a tentativa automaticamente quando o resultado SMTP é incerto.

## Validação antes de usar com clientes

- [ ] Em homologação, use contatos internos autorizados e um SMTP controlado. Confira exclusões com um cadastro repetido e outro sem consentimento.
- [ ] Envie o teste pessoal. Valide o remetente, a resposta, a autenticação no provedor, o conteúdo no celular e os destinos dos links.
- [ ] Faça uma campanha piloto restrita à lista interna. Confirme no histórico que cada endereço elegível recebeu uma única tentativa e valide o evento de entrega quando integrado.
- [ ] Clique em um link, confira o resultado e teste o descadastro com uma caixa dedicada. Confirme que o endereço deixa de ser elegível em todas as listas.
- [ ] Simule o teste A/B/C e os três caminhos da jornada. Em homologação, aplique a etiqueta a um contato autorizado e confira o histórico da automação e a tarefa ou etiqueta resultante.
- [ ] Confira as filas e os limites antes de habilitar envios para clientes. Comece com uma lista pequena e acompanhe falhas, devoluções e reclamações antes de ampliar o volume.
