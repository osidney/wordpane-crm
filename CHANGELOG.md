# Histórico do WordPane CRM

## 5.1.5

- Em Tarefas → Organizar → Aparência dos cards, escolha Padrão, Faixa lateral ou Fundo suave para a Lista e o Kanban.
- O destaque pode seguir a prioridade, a primeira etiqueta ou a lista. Cada pessoa pode ajustar as cores das suas listas e restaurar a cor automática.
- A escolha fica salva por usuário e empresa. A atualização da 5.1.4 mantém o visual atual de quem ainda não escolheu um modelo e dispensa novas migrações.

## 5.1.4

- O proprietário pode gerar, substituir e revogar convites por link em Configurações → Equipe, mesmo sem servidor de e-mail. Cada link vale por 48 horas e dá direito a um único cadastro como membro. Quem recebe o convite pode editar o nome e o e-mail sugeridos e definir a própria senha.
- As tarefas agora mostram a prioridade uma única vez, em um indicador compacto comum à lista, ao Kanban e à matriz. Tarefas sem prioridade ficam sem o indicador.
- A atualização a partir da 5.1.3 requer a migração 0237_team_invites. Os convites por e-mail e o cadastro com senha temporária continuam disponíveis.

## 5.1.3

- Agora é possível remover um anexo pela ficha, pelo comentário ou pela prévia da tarefa. O CRM pede confirmação, preserva o histórico e atualiza a quantidade de arquivos.
- A lista e os cartões exibem o progresso das subtarefas em um contador compacto com a quantidade concluída e o total.
- A atualização da 5.1.2 não requer migrações adicionais.

## 5.1.2

- Um clipe mostra a quantidade de anexos na listagem de tarefas, incluindo os comentários. Abra a prévia para consultar imagens, PDFs e textos, alternar entre arquivos ou baixar o original.
- Ao criar ou editar uma tarefa, é possível reutilizar uma etiqueta de outra tarefa visível com o nome e a cor já definidos.
- A atualização da 5.1.1 dispensa novas migrações e mantém os arquivos e as etiquetas existentes.

## 5.1.1

- Tarefas aceita arquivos nos comentários, inclusive sem texto, e permite colar anexos na criação, edição e ficha da tarefa. A lista vem antes das etiquetas, que agora exibem a cor em todo o nome, seguida pelo responsável.
- A Caixa de entrada abre na primeira mensagem não lida. Em conversas já lidas, mostra o fim do histórico. Uma busca por mensagem continua levando ao resultado escolhido.
- Meu perfil reúne identificação, dados de acesso, tema pessoal e notificações. Os formulários de edição abrem sob demanda.
- Ao atualizar da 5.1.0, faça backup do banco e dos anexos e aplique a migração 0236 antes de iniciar a nova versão. Anexos anteriores permanecem vinculados às respectivas tarefas.

## 5.1.0

- Configurações → Canais → WAME reúne instâncias, diagnóstico e ativação independente de WhatsApp oficial, Instagram Direct, Messenger e Telegram. A central distingue a autorização solicitada da confirmação por mensagem recebida. O administrador pode revelar a URL privada, revisar mudanças e remover a conexão.
- Novas conversas de texto seguem os fluxos de atendimento da caixa de entrada, com acesso por conexão e respostas pelo canal de origem. O identificador da instância separa históricos e permissões. Anexos enviados, áudio, modelos, citações, grupos e a conexão por QR não fazem parte desta entrega da WAME.
- Ao atualizar da 5.0.2, faça backup e aplique as migrações 0234 e 0235 antes de habilitar a integração. O recurso é opcional. Para usá-lo, defina `WAME_ENABLED=true`, recrie o serviço, autorize os perfis no provedor e configure o webhook HTTPS conforme `specs/192-wame-multicanal/quickstart.md`. Nenhum canal é ativado na atualização.

## 5.0.2

- O funil agrupa os filtros adicionais com contador e mantém busca, atrasos e visualização à mão. Os rodapés dos cards alinham o responsável e a data, inclusive em negociações sem responsável. A origem evita repetir o nome do canal e as atividades antigas exibem uma data compacta.
- Em Configurações → WhatsApp, administradores podem testar uma chave própria da WAME para verificar telefone, bloqueio e webhook. Apenas diagnóstico, sem armazenar a chave, alterar canais ou trafegar mensagens.
- A atualização da 5.0.1 dispensa migrações. Atualize o serviço com a nova imagem. Para habilitar o diagnóstico opcional, configure `WAME_DIAGNOSTIC_ENABLED=true` no serviço e recrie o contêiner.

## 5.0.1

- O menu lateral exibe a busca logo após a marca, sem o cartão repetido de espaço de trabalho.
- Em Contatos, o filtro de etiquetas fica ao lado de segmento e etapa. A seleção permite pesquisar e combinar etiquetas, recuperar filtros salvos e acessar a central conforme a permissão. As ações em lote aparecem ao selecionar contatos.
- A atualização da 5.0.0 dispensa migrações. Após publicar a imagem 5.0.1, atualize o serviço e recarregue a página.

## 5.0.0

Reformulação visual da área autenticada do CRM. A atualização a partir da 4.7.0 dispensa novas migrações e preserva as configurações de marca e de acesso.

- Menu lateral, cabeçalhos, filtros, indicadores, tabelas e estados de foco seguem um padrão compartilhado entre os módulos. As notificações do cabeçalho usam os lembretes e atendimentos já disponíveis para o usuário.
- A Caixa de entrada alterna entre lista e fotos com identificação do canal. O número de mensagens aparece quando o canal informa a quantidade. O modo foco amplia a conversa sem descartar o rascunho. A busca no histórico inclui textos, legendas e nomes de anexos.
- Os detalhes de contatos e grupos reúnem atendimento, dados comerciais, integrações e ações rápidas conforme a conversa e as permissões.
- Meu dia, Tarefas e Agenda ganharam opções de acompanhamento e navegação. A Agenda inicia na semana. O funil permite alternar entre quadro e lista, consultar indicadores e iniciar o cadastro pela etapa aberta.
- Contatos ganhou um diretório com filtros e acesso ao atendimento. Resultados exibe a evolução das vendas e a distribuição por origem e responsável, respeitando o acesso aos dados.
- Para atualizar uma instalação, aguarde a publicação da imagem 5.0.0, siga o procedimento de backup do `INSTALL-IA.md` e valide a Caixa de entrada após recarregar o navegador. Os roteiros locais estão em `tests/e2e/experiencia-5.md`.

## 4.7.0

Entrega local cumulativa de Marketing, com quatro migrações (0230 a 0233). Faça backup antes da atualização. Consulte specs/189-paid-acquisition/quickstart.md.

- 4.1 · Jornada do cliente em Marketing, negociação e origem do contato, com registros do atendimento e do financeiro.
- 4.2 · Diagnóstico, links rastreáveis e eventos de conversão paginados sem o corte dos 250 leads.
- 4.3 · Rentabilidade por conta, canal e campanha, conjuntos e públicos quando identificados.
- 4.4 · Formulários de anúncios Meta e Google, TikTok via Make e páginas externas.
- 4.5 · Automações de entrada por campanha, conjunto e anúncio com etiqueta, etapa, responsável e tarefa.
- 4.6 · Especialista Enzo, análise de campanhas, comparação de responsáveis e simulação de verba.
- 4.7 · Revisão de alterações, histórico e pausa automática opcional por limite de gasto. Escrita externa permanece desativada por padrão.

## 4.0.0

- Agentes de IA com Atlas, radar de pendências em 16 áreas, nove modelos de equipe e planejamento local ou pelo provedor de gestão.
- Missões com simulação, revisão pelo proprietário, limites por ação, pausa e histórico. A autonomia começa desligada. Ações externas continuam nos módulos de origem.
- Memória compartilhada com teste antes da aprovação, decisões em Meu Dia e vendas associadas em Resultados.
- Aplicar as migrações 0228 e 0229 com a aplicação após backup. Guia em specs/188-ai-missions/quickstart.md.

## 3.25.0

- Central de etiquetas com painel, resultados, segmentos dinâmicos, fluxos e histórico. Etiquetas próprias para conversas, negociações, tarefas, projetos e empresas da prospecção.
- Critérios automáticos, revisão assistida e classificação opcional por IA, validade, restrições por equipe, grupos exclusivos e mesclagem protegida.
- Integração com Agenda, Meu Dia, campanhas, follow-ups e eventos comerciais. O guia das etapas 3.19 a 3.25 está em specs/187-labels/spec.md.
- Faça backup e atualize o aplicativo com as migrações 0224 a 0227 em conjunto, preservando os volumes. A classificação por IA permanece desativada até a configuração de cada etiqueta.

## 3.18.0

- Etiquetas de contatos, segmentos, regras de classificação e acompanhamento.
- Voz por provedor, prévia manual e preferência de áudio no WhatsApp.

## 3.17.0

- Central de IA com conexões criptografadas por empresa, modelos por função e agente, contingência opcional para texto, laboratório comparativo e orçamento com aviso. Inclui sugestão revisável de escopo em Propostas e geração de imagens com Gemini no Estúdio.
- Atualize o aplicativo preservando volumes e aplique a migração 0221. As chaves anteriores continuam válidas. Defina AI_CUSTOM_BASE_URLS apenas para endereços HTTPS personalizados autorizados.

## 3.16.1

- Botões de gravação e envio mais compactos e alinhados às ferramentas da conversa, com área de toque maior no celular. Atualize o aplicativo preservando os volumes, sem migrações adicionais.

## 3.16.0

- Redes sociais ganha seleção de perfil por usuário e empresa, consulta automática da comunidade, aprovações por etapa, fila editorial e desempenho consolidado por conexão. Configuração de publicação em Contas conectadas. Atualize o aplicativo preservando volumes. Não há migração adicional.

## 3.15.2

- Caixa de entrada com novos botões de gravação e envio, indicador de áudio e prévia responsiva. A medição do microfone para ao concluir a gravação. Atualize o aplicativo preservando volumes, sem migrações adicionais.

## 3.15.1

- Redes sociais ganhou gráficos comparativos, mapa de horários, classificação por leads e sugestões de IA por conta e período. Atualize o aplicativo preservando os volumes. Sem migrações adicionais.

## 3.15.0

- Entrada automática pela área de clientes para titulares elegíveis. Vínculos com e-mails diferentes ou revogados exigem autorização em Segurança, sem troca de códigos. Atualize os CRMs antes do painel.

## 3.14.1

- A caixa de entrada gera prévias WebP para imagens, renderiza uma janela do histórico extenso e atualiza em lote apenas as conversas alteradas pelos eventos de mensagem.
- Atualize o aplicativo preservando volumes. Sem novas migrações em relação à 3.14.0.

## 3.14.0

- Recuperação do acesso administrativo por instalação e entrada integrada opcional pela área de clientes. O proprietário autoriza ou revoga o vínculo em Configurações → Segurança.
- Atualize o CRM primeiro, mantendo os volumes. A migração 0220 adiciona o vínculo por empresa. Atualize então o painel. Configure o SMTP do CRM para a recuperação por e-mail.

## 3.13.2

- A caixa de entrada reutiliza consultas às fotos dos contatos e pausa a renovação de fotos fora da tela. O cabeçalho separa o responsável da situação do atendimento.
- Imagens na conversa e na prévia de envio podem ser ampliadas sem sair do CRM. A abertura em outra aba é opcional.
- Atualize o aplicativo preservando os volumes. Sem migração de banco.

## 3.13.1

- Integra o WhatsApp da área de clientes ao CRM escolhido. Valida a instância, protege o canal gerenciado e mantém a seleção de conversas e grupos.
- Atualize primeiro o CRM, preservando os volumes. A migração 0219 registra o vínculo e impede o reprocessamento de comandos. Atualize depois o painel e o worker. Para conexões anteriores, use Vincular ao CRM na área de clientes.

## 3.13.0

Entrega local consolidada das sete etapas de autonomia. Atualize somente a aplicação com o banco PostgreSQL 16 e os volumes preservados. O inicializador aplica as migrações 0217 e 0218. Não há ativação automática de missões ou canais.

- **3.7.0** · Central de autonomia com orientação por área, objetivo, equipe e acesso ao diagnóstico.
- **3.8.0** · Limites diários, horários, ações, especialistas e canais ou setores. Pausa central e revisão concorrente de configurações. Os orçamentos de IA permanecem no controle de custos existente.
- **3.9.0** · Métodos e cenários de laboratório para 14 especialidades.
- **3.10.0** · Missões recorrentes de prospecção vinculadas a um especialista e à versão da equipe. Verificação de evidências, consentimento, recusas, respostas e limites.
- **3.11.0** · Jornada comercial de qualificação, proposta e reunião. Controle antes dos efeitos automáticos de atendimento, retornos e fila editorial.
- **3.12.0** · Gestores acompanham pendências em dez áreas. Tarefas internas vinculadas à origem, com acompanhamento pelo Meu Dia e reversão quando disponível.
- **3.13.0** · Histórico por área, indicadores de 24 horas, revisão de configuração, simulação sem envio e proteção contra reservas concorrentes.

A central restringe os fluxos integrados. A opção Seguir o módulo conserva a operação anterior e seu histórico próprio. A pausa não cancela ações já iniciadas ou enviadas ao provedor. Uma ação por ferramenta e uma por resposta contam separadamente. As permissões de faturamento, publicação e atendimento continuam sob responsabilidade do módulo de origem.

## 3.6.4

- Meu dia com destaque na leitura das linhas e barra lateral recolhida com controles alinhados.
- Buscar módulo reúne a organização pessoal de menus, submenus, favoritos e separadores.
- Para atualizar, reconstrua a aplicação preservando o banco e os volumes. Sem nova migração.

## 3.6.3

- Agenda com programação lateral limitada ao calendário e linhas de compromissos responsivas por data.
- Agendamentos com horários mais legíveis, seleção destacada, navegação e painel de ações compactos.
- Para atualizar, reconstrua a aplicação preservando o banco e os volumes. Sem nova migração.

## 3.6.2

- Paginação compartilhada no CRM e no portal, com suporte a links, formulários e cursores.
- Sessões em grupos de quatro na equipe e em Instalar CRM, com destaque para o acesso atual.
- Configuração de horários responsiva e galeria dos 11 modelos de e-mail do CRM, portal e cursos.
- Para atualizar, reconstrua a aplicação preservando o banco e os volumes. Sem nova migração.

## 3.6.1

- Tarefas com grupos por prazo, fotos, cronômetro, progresso e compromissos do dia.
- Agenda mensal com seleção de data, filtros rápidos e programação lateral vinculada ao histórico do mês.
- Portal com alternativa de senha alinhada ao formulário de acesso.
- Para atualizar, reconstrua a aplicação preservando o banco e os volumes. Sem nova migração.

## 3.6.0

Entrega conjunta das etapas 3.2 a 3.6 no ambiente local.

- Em Aparência, o proprietário pode pré-visualizar e definir as cores da empresa, menu lateral, destaques de IA e balões de conversa.
- Marca permite configurar separadamente o login da equipe e o do portal do cliente.
- Navegação com busca, favoritos individuais e grupos recolhíveis. Equipe com filtros, indicadores, cadastro em janela e gerenciamento de sessões pelo proprietário.
- Convite do portal nos detalhes da conversa individual de WhatsApp, com verificação de cadastro, confirmação do perfil, registro da operação e aviso em rascunho. Requer módulo ativo, autorização e e-mail configurado.
- Atualização do serviço app mantendo os volumes. As novas preferências usam os registros existentes da organização. Conferir logins, temas e convites com dados de teste antes de publicar.

## 3.1.5

- Simplifica Marketing em cinco seções e mantém os atalhos para contas e desempenho social.
- Pausa a central de ligações e as novas configurações e pilotos de telefonia. Mantém os registros anteriores.
- Organiza a Central de ajuda por assunto com busca, tours e guias numerados.
- Permite criar, editar e remover assinaturas pessoais e da equipe com variáveis e prévia. Migração aditiva 0216_custom_reply_signatures.

## 3.1.4

- Restaura perfil e som no menu lateral e organiza o cabeçalho da conversa conforme o espaço disponível.
- Amplia os guias, busca, diagnóstico de problemas e ligação com Perguntar ao CRM.
- Assinaturas manuais com prévia, padrão da organização e preferência por atendente e conversa. A configuração antiga é respeitada enquanto não houver padrão explícito.
- Atualização local do app com migração aditiva 0215_reply_signatures. Preservar os volumes e confirmar a migração na inicialização.

## 3.1.3

- Padroniza as 12 seções de Redes sociais com título fixo, navegação e cabeçalho contextual nessa ordem. Remove orientações repetidas no Estúdio e preserva as da Caixa de entrada.
- Recompilar o serviço app. Sem migrações ou alteração de credenciais.

## 3.1.2

- Padroniza Configurações e o Guia de início. Identifica as automações do Instagram em Redes sociais no catálogo de módulos.
- O Estúdio distingue o modelo de imagem da arte atual do padrão da conexão e oferece acesso direto à configuração.
- Recompilar somente o app local. Sem migrações ou alteração de credenciais.

## 3.1.1

- Cabeçalho e navegação de Redes sociais alinhados em Automações e no Estúdio. Trocar de seção preserva a margem superior e evita recarregar a página inteira.
- Recompilar o serviço app local. Sem migrações ou alteração de credenciais.

## 3.1.0

- Redes sociais centraliza o Estúdio, o calendário, a biblioteca, a equipe editorial, aprovações e a navegação de automações. Marketing mantém o acesso à análise orgânica.
- Links anteriores do Marketing e da Agenda mantêm conexão e item de origem. Permissões e regras de publicação preservadas.
- Recompilar o serviço app. Sem migrações ou alteração de credenciais.

## 3.0.2

- Abas sem fundo no hover, seleção sublinhada e margens compartilhadas nas áreas de trabalho.
- Hierarquia da caixa de entrada, destaque exclusivo da pasta ativa no e-mail e cronômetro lateral nas tarefas.
- Atualização local por recompilação do serviço app. Sem migrações.

## 3.0.1

- Padrão visual de Prospecção aplicado aos módulos de atendimento, vendas, operação, marketing, formação, gestão e inteligência. Abas compactas, indicadores compartilhados e destaque violeta para orientação da IA.
- Corrige o contraste de botões em faixas escuras e mantém o fundo configurado nas conversas.
- Sem migrações adicionais em relação à versão 3.0.0.

## 3.0.0

- Interface com fonte Inter, superfícies neutras, navegação compacta e componentes compartilhados. Preferências personalizadas de fonte e tema continuam disponíveis.
- Prospecção com indicadores e empresas em grade ou lista. Estúdio de conteúdo com prévia de publicação e suporte a Story do Instagram com uma mídia.
- Atualize o aplicativo após o backup habitual. Esta versão não exige migração adicional em relação à 2.23.0.

## 2.23.0

- Portal do cliente com visão geral, busca, agenda, pendências, orçamentos, perfil, sessões e verificação em duas etapas opcional.
- Solicitações do portal na Caixa de entrada com atribuição, anexos, avisos, reabertura, sugestões de IA revisadas pela equipe e acompanhamento no Meu Dia e em Resultados.
- Academy com certificados personalizáveis, trilhas reorganizadas e ajustes no player.
- Faça backup e aplique as migrações 0210 a 0214. Consulte o [guia do portal](docs/portal-do-cliente.md).

## 2.22.0

- Distribuição acumulada da Academy. Loja com identidade própria, planos de serviços, pacotes de cursos, cupons, contratos e assinaturas.
- Marco 2.21.0 · Indicadores de aprendizagem, relatório CSV e sugestões com IA.
- Marco 2.20.0 · Tutor com transcrição, voz, referência a trechos e suporte. Criação assistida de aulas e questões.
- Marco 2.19.0 · Trilhas, pré-requisitos, avaliações, limite de tentativas e certificado com QR.
- Marco 2.18.0 · Acessos por pagamento, lembretes, avisos de aulas novas e tarefas de acompanhamento opcionais.
- Marco 2.17.0 · Área do aluno com controles de vídeo e avanço opcional. Matrículas, progresso e permissões foram antecipados na 2.16.0.
- Faça backup e aplique as migrações 0207 a 0209. Confira [Cursos e treinamentos](docs/cursos.md) antes de habilitar as automações.

## 2.16.0

- Confirmações do CRM seguem o tema da instalação e identificam a ação antes de excluir registros ou descartar alterações.
- A atualização aplica a migração 0206 automaticamente. A equipe decide quando ativar Cursos e treinamentos e liberar os acessos.

- Novo módulo opcional Cursos e treinamentos com editor, matrículas individuais ou por serviço e acompanhamento no CRM.
- O portal do cliente ganhou catálogo, aulas com vídeo em modo normal, teatro e tela cheia, anotações, materiais, tutor e certificados.
- A Agenda mostra os períodos de acesso da equipe. Meu Dia mostra vencimentos e Resultados reúne atividade e certificações.

## 2.15.0

- Marketing ganhou metas, análise de tráfego pago, mapa de calor de leads, funil de vendas, simulação de verba e prévia de relatórios. O detalhamento por dispositivo e região aceita CSV com validação dos cliques.
- Os relatórios agora permitem exportar campanhas em CSV e agendar o envio do link por e-mail ou WhatsApp.
- A fila editorial permite editar pautas, abrir rascunhos e excluir itens sem apagar publicações da biblioteca.

## 2.14.8

- Corrigida a sobreposição de miniaturas e legendas nas visualizações Grade e Lista ao selecionar publicações para automações de Instagram.

## 2.14.7

- Agenda com Programação, filtros por categoria, cliente, agente, canal, responsável, situação e execução, além de prioridades e análise opcional de indicadores.
- Publicações, pautas, atendimento, prospecção, contratos e prazos dos módulos integrados à Agenda e ao Meu Dia, sem reservar horários.
- Resultados de automações do Instagram por conta em Resultados.

## 2.13.4

- Comentários do Instagram com indicadores, galeria com contagens, filtros por origem e acesso ao Direct vinculado.
- Resultados com evolução diária, taxas por automação, atividade detalhada e sugestão de mensagem com IA sob demanda.
- Atualize o aplicativo sem migração de banco de dados.

## 2.13.3

- Automações de Instagram com busca por nome e gatilho, filtro de situação, resumo de 30 dias, cartões horizontais e acesso aos resultados de cada regra.
- Padronização de navegação, cabeçalhos, indicadores e cartões em áreas internas, incluindo Campanhas, Propostas, Contatos, Prospecção e Formulários.
- Gestão autônoma usa o horário do navegador para exibir a última análise e o histórico sem conflito com o fuso do servidor.
- Atualize a aplicação sem migração adicional. As regras e permissões existentes são preservadas.

## 2.13.2

- Automações do Instagram em quatro seções, com resumo, prévia da conversa, variações públicas, sugestão de Direct por IA e revisão antes da ativação.
- Atualize a aplicação sem migração adicional. As regras existentes mantêm os gatilhos e a configuração de envio.

## 2.13.1

- Instagram · alinhamento dos campos e das mensagens de teste, quebra de links longos e correção das opções de participante. Sem migração adicional.

## 2.13.0 — 2026-12-21

- Automações do Instagram com seleção de até 500 publicações, regras para publicações futuras, filtros de mídia e reutilização da regra ao agendar conteúdo no Marketing.
- Respostas públicas com variações e emojis, gatilhos, botões no Direct e sequências com espera, envio de materiais, movimentação de etapas e transferência para a equipe.
- Biblioteca de divulgação e métricas de links, respostas e vendas atribuídas. Os anexos nativos dependem do suporte do canal. Consulte o [guia de automações](docs/instagram-post-automation.md).
- Na atualização da 2.8.3, preserve o banco e a mídia, faça backup e aplique as migrações 0202 a 0204 antes da inicialização. Verifique a URL pública HTTPS para entrega dos arquivos e os webhooks da conta antes de ativar novas regras.

## 2.8.1

- Grupos em Todas e Não lidas, busca unificada e filtro dedicado.
- Respostas manuais a comentários na caixa, fotos disponíveis e histórico com identificação das automações confirmadas.

- Caixa de entrada com comentários persistidos por conta, recepção por webhook, paginação e reconsulta de divergências.
- Recuperação de comentários já recebidos pelas automações do Instagram, avisos de novas interações e rascunhos com IA sob demanda.

## 2.8.0

- Estúdio Criativo com seleção de modelos por conexão, oito estilos, cinco formatos e referência visual da biblioteca da empresa.
- Variações e montagem de carrosséis para revisão no editor de publicações.

## 2.7.0

- Estúdio de redes sociais com calendário, publicação multicanal, variações por conta, biblioteca, artes com IA e planejamento em lote.
- Revisão no portal do cliente, fila editorial supervisionada ou automática com autorização do proprietário e atribuição de vendas por links rastreáveis.
- Espaçamento do resumo de Marketing no Meu Dia.

## 2.0.3

- O Perfil da Empresa no Google é validado pelas avaliações no Zernio e aparece com acesso à reputação, separado das mensagens diretas e de Google Ads.

## 2.0.2

- Configurações do Zernio identifica contas de anúncios separadamente das caixas de mensagens. Google Ads usa o ícone oficial em Marketing e no painel de conexões.

## 2.0.1

- Meu Dia destaca a prioridade do período e reúne agenda, atalhos e pendências por escopo. Acesso rápido à Inteligência para proprietários.

## 2.0.0

- Inteligência reúne prioridades, oportunidades, memória de clientes, metas por agente, gestão autônoma e análise de receita para o proprietário.
- Perguntar ao CRM oferece consulta por texto e voz e atalhos para revisar ações. A transcrição depende da configuração do provedor.
- A migração 0196 registra metas por agente. Os novos gestores começam desativados. Veja [o roteiro de verificação](docs/inteligencia.md).

## 1.70.0

- Marketing reúne Redes sociais, Reputação, Comentários, Menções, Ligações e Conversões. A Caixa de entrada oferece atalhos e o Meu Dia pode mostrar avaliações pendentes.
- Migrações 0192 a 0194 para publicações, preferências de acompanhamento e comprovantes de conversão. Ações externas têm controles independentes e ficam desligadas por padrão.
- [Configuração e validação](docs/marketing-170.md).

## 1.63.0

- Marketing com nove redes via Zernio, tráfego do site (GA4), SEO (Search Console), biblioteca de criativos, retorno e auditoria de conversões. A migração 0191 preserva as contas diretas.
- Consultores de marketing no painel. Alterações de campanhas por confirmação do proprietário ficam desativadas por padrão. Consulte o [guia de Marketing](docs/marketing.md).

## 1.62.0

- Módulo opcional Inteligência de Marketing com conexões de leitura Google Ads e Meta Ads, campanhas e criativos, indicadores comerciais, qualidade de leads, análise assistida, Meu Dia e ficha de contato.
- PDF por período, arquivo mensal por moeda e links temporários revogáveis. A migração 0190 é aditiva. Configure os aplicativos OAuth conforme [o guia do módulo](docs/marketing.md) antes de conectar contas.
- Mais identificadores de rastreamento preservados na captura de formulários.

## 1.61.0

- Gestão em Agentes de IA, com 15 áreas, simulação, fila de recomendações, políticas, histórico e orientação no Meu dia. Diagnóstico manual disponível com a gestão pausada.
- Ciclos programados e por evento, limites por área, aprovações e execução interna opcional. Sínteses com IA dependem de agente publicado e orçamento.
- Migração aditiva 0189. A atualização não habilita gestores nem libera mensagens, cobranças ou alterações de contratos. Consulte [o guia de gestão](docs/gestao.md).

## 1.49.1

- Alinhamento dos controles de planejamento, recorrência, compartilhamento e etiquetas na criação e edição de tarefas. Sem migração adicional.

## 1.49.0

- Portal do cliente com leitura do contrato, prévia da assinatura por nome completo e comprovante no PDF. O gestor do CRM pode copiar o link de assinatura de contratos pendentes.
- Agenda compartilhada, cadastro e faturamento por link do WhatsApp seguem o visual do portal em desktop e celular.
- A atualização da 1.48.0 preserva os aceites existentes, sem migração extra. Reabra a página para concluir assinaturas iniciadas na versão anterior. [Fluxo e validação](specs/176-portal-signature/spec.md).

## 1.48.0

- Tarefas em lista, Kanban, linha do tempo, calendário e matriz, com preferências por integrante e lista, pastas, filtros salvos e edição em lote.
- Prioridades, etiquetas, dependências, recorrência por dias da semana, lembretes, estimativas, cronômetro, Pomodoro e relatório de carga.
- Planejamento por texto, sugestões de IA, áudio, modelos de projeto, automações opcionais do CRM e progresso compartilhável no portal.
- Atualização a partir da 1.38.0 requer backup e migrações 0186 a 0188 antes de atender requisições. As automações exigem ativação explícita. Consulte [Tarefas](docs/tarefas.md).

## 1.38.0

- A área do cliente reúne catálogo, serviços, contratos, solicitações, cobranças e notas fiscais. O gestor pode revisar preço, vigência e permanência antes de aceitar. O histórico preserva a versão aceita.
- Serviços e contratos permite configurar planos, modelos, vínculos, aprovações e renovação com novo aceite. O CRM pode preparar tarefas, registrar o lead, gerar cobranças e acompanhar pagamentos.
- Notas fiscais de serviço permite preparar NFS-e pelo Asaas ou Notaas. A emissão automática exige configuração específica.
- Atualização requer backup e migrações até 0185. Habilite os módulos em Configurações após a atualização. Revise os [procedimentos comerciais](docs/servicos-e-contratos.md) e [fiscais](docs/notas-fiscais.md) antes de autorizar automações financeiras.

## 1.29.4

- A caixa de entrada abre os dados enviados na ficha do contato, separa a autorização de campanhas e identifica a tarefa vinculada à negociação.
- As filas e os cartões ficam mais compactos no desktop. A área de clientes organiza busca, vínculo e solicitação de dados.

## 1.29.3

- O adaptador de IA omite a temperatura no gpt-6-luna da OpenAI e respeita recusas explícitas desse parâmetro nas tentativas do mesmo modelo.
- Uma falha de geração no atendimento automático registra o diagnóstico e mantém a IA disponível para a próxima mensagem. Pedidos de atendimento humano continuam com prioridade.

## 1.29.2

- Revisão responsiva da Prospecção, indicadores, cadências, histórico, recusas e chamadas. Os indicadores passam a acompanhar o espaço disponível no painel.
- Sem novas migrações além das previstas na 1.29.1.

## 1.29.1

- Prospecção interrompe cadências por resposta ou recusa do destino mesmo sem vínculo. Uma liberação administrativa exige evidência e preserva o histórico.
- Histórico por tentativa, tarifa estimada, teto por plano, custo final informado pela administração e revisão do atendimento. Correção do impasse entre duas confirmações de e-mail concorrentes.
- Resultados por vendedor, especialista informado e canal, com objeções, descadastros ativos e atribuição de vendas em 30 dias.
- O piloto de voz confere instruções publicadas. Transferências com falha ou sem confirmação podem gerar tarefa interna sem rediscagem.
- Aplique as migrações 0176 a 0178 antes de iniciar a versão. Confira o [roteiro comercial](specs/173-commercial-operations/spec.md) e o [piloto de voz](tests/e2e/voice-specialist.md). Instalações sem tarifas e sem teto mantêm o fluxo assistido.

## 1.29.0

- Entrega local conjunta das frentes 1.26 a 1.29. Prospecção recebe fila diária, interrupções, revisão assistida de contatos e indicadores por responsável.
- O piloto de voz verifica especialista, número e destino de transferência. A configuração antiga de três campos fica desabilitada. Não há ativação automática.
- Migrações 0173 a 0175. Consulte [validação e reversão](specs/173-commercial-operations/spec.md) antes de qualquer atualização externa.

## 1.25.0

- Prospecção oferece coleta opcional por sites antes da qualificação por especialista, com orçamento e revisão.
- Cada empresa pode ter um plano comercial com responsável, até 12 etapas e indicação das permissões. Salvar não envia mensagens.
- A ligação vinculada à conversa permite preparar uma tarefa com resumo editável. A discagem piloto pelo ElevenLabs com Twilio é opcional e fica desativada por padrão.
- Migrações 0171 e 0172. Consulte o [roteiro de validação](specs/172-commercial-pilot/spec.md) antes de homologar.

## 1.24.0

- Coordenação opcional por intenção com contexto da conversa, transcrições, limite de confiança e revisão no Laboratório.
- Equipe Desenvolvimento comercial com nove perfis e 36 cenários. A prospecção permite selecionar o especialista da busca ou qualificar até 25 empresas para revisão humana.
- Conector de pós-chamada do ElevenLabs com assinatura, transcrição por participante e análise disponível na conversa vinculada. Migrações 0169 e 0170.
- [Roteiro de revisão e limites](specs/171-agent-coordination/spec.md).

## 1.23.0

- Agentes de IA ganha permissões independentes de consulta e operação assistida nos nove módulos. A equipe revisa e confirma uma operação pelo cartão da sugestão pendente na conversa.
- As prioridades comerciais permitem programar um retorno pelo especialista da rota, com autorização individual, verificação de consentimento e interrupção por mudança de contexto. Recuperação exibe indicadores dos últimos 30 dias por etapa.
- Em Conhecimento, conecte uma API JSON, ERP, n8n, WooCommerce, Google Sheets ou Drive. Revise uma prévia e escolha o escopo e a frequência. Os agentes consultam somente a última versão aprovada. Webhooks permitem alterar as assinaturas e enviar um teste assinado.
- O aprendizado supervisionado compara respostas antes e depois, testa exemplos anteriores e impede aprovar regressões. Aprovação e reversão alteram o rascunho da equipe.
- Para atualizar, faça backup, mantenha a chave de criptografia e aplique a migração 0168 antes do atendimento. Nenhum módulo ou envio é ativado na atualização. O painel de webhooks exige API_V1=on. Na reversão, preserve a tabela de testes, pause consultas agendadas de conectores e evite editar fontes, equipes e retomadas na versão anterior.

## 1.22.0

- O funil destaca avanços confirmados por agentes, com origem, destino, horário e histórico recente. A IA recebe as próximas etapas e os requisitos do funil. Ganho e perda continuam sob controle humano.
- Voz por agente no WhatsApp com prévia e limites da conta ElevenLabs. A equipe aguarda a transcrição de áudio e encaminha para atendimento humano quando não consegue interpretar o áudio.
- Diagnóstico, metas e indicadores de participação dos agentes. As transferências podem incluir um resumo estruturado. As sugestões permitem abrir registros autorizados de módulos de negócio, revisar retornos e editar correções antes da aprovação.
- As integrações podem assinar eventos de resposta do agente e de mudança de etapa. Nenhuma inscrição é adicionada automaticamente.
- Antes de atualizar, faça backup e aplique as migrações 0166 e 0167 na ordem habitual. Confira o diagnóstico e valide as regras em Copiloto antes de liberar automações. A atualização preserva os modos de operação. Se voltar à imagem anterior, suspenda novas assinaturas desses dois eventos e evite salvar equipes com o editor antigo.

## 1.21.0

Consolidação local do roteiro 1.15–1.21.

- A caixa de entrada distingue responsável, autor das mensagens e atividade da IA. A identificação abre o histórico de respostas e transferências registradas.
- A biblioteca passa a 100 agentes e 30 equipes. Inclui busca por segmento, filtros, favoritos, paginação, retratos e cenários de teste.
- Minhas equipes permite criar, duplicar e combinar perfis, configurar regras e transferências e salvar modelos privados. A central publica as equipes em conjunto.
- Permissões individuais para consulta de registros do contato em nove módulos de negócio. A leitura é opcional e não altera os registros. Clínicas, Estéticas e Advocacia exigem Copiloto.
- Criador por descrição, coordenação com Atlas, simulação de rotas e indicadores dos integrantes. A geração por IA pode consumir créditos.
- Atualize a imagem sem migração de banco. Mantenha a central como está até revisar o rascunho e as prioridades. Ao voltar a uma imagem antiga, evite republicar a equipe até restaurar uma versão compatível com grupos.

## 1.14.1

- Meus agentes ganhou ações de pausa, ativação, duplicação e remoção no próprio card. A cópia fica pausada, sem regras, transferências ou autorizações automáticas.
- Ao remover, confira regras, transferências e cenários críticos e escolha se outro agente disponível deve assumir os vínculos. A alteração permanece no rascunho até a publicação da equipe.
- Atualize a imagem sem migração. Modelos, versões anteriores, histórico de atendimentos e custos permanecem disponíveis.

## 1.14.0

- A biblioteca em Agentes de IA reúne 20 perfis com retratos editáveis, exemplos de conversa, regras e permissões. Seis equipes trazem transferências prontas para revisar.
- Personalize a empresa, conexão, funil, etapa e atendimento humano antes de adicionar ao rascunho. O canal inicial é Somente laboratório. O modo de atendimento das conexões existentes permanece igual.
- O Laboratório oferece 83 cenários por especialidade. Testes com IA podem consumir créditos e não certificam a publicação nem executam ações reais.
- Atualize a imagem sem migração. Modelos são opcionais e não alteram a equipe publicada. Para usá-los em atendimento, revise as regras, o canal e as permissões e publique a equipe.

## 1.13.11

- A central de agentes permite oferecer horários, link individual ou ambos. O agente pode exigir antecedência maior, limitar o período e aceitar escolhas como “o segundo horário”. Cancelamento e reagendamento exigem permissão e confirmação.
- A Agenda consulta conflitos no Google Calendar conectado antes de oferecer e reservar horários. Se a consulta falhar, não confirma a reserva.
- Atualize a imagem sem migração. Revise as permissões e os limites antes de publicar a equipe. Os canais mantêm o modo atual.

## 1.13.10

- Arraste um PDF para a conversa, confira o anexo e acrescente uma legenda antes de enviar.
- O CRM rastreia anexos enviados pela Uazapi e reconcilia recibos atrasados, inclusive quando a resposta inicial se perde. A espera por anexos passa de 25 para 90 segundos. Sem confirmação, o CRM consulta o envio original sem repetir a mensagem.
- Atualize a imagem mantendo as configurações. Sem novas migrações em relação à 1.13.9. Para quem atualiza da 1.13.4, a inicialização aplica a migração 0165_lead_actions.

## 1.13.9

- O menu, o funil e o painel da negociação compartilham uma conexão de atualizações por aba. Isso libera conexões do navegador para carregar o quadro e a Agenda ao usar duas abas.
- Sem novas migrações em relação à 1.13.8.

## 1.13.8

- O botão Fechar e a tecla Escape permitem sair de Agendar mensagem e Criar reunião durante o carregamento da Agenda. A consulta é cancelada ao fechar.
- Sem novas migrações em relação à 1.13.7.

## 1.13.7

- O card de negociação permite agendar mensagens, acompanhar envios pendentes e criar reuniões do Google Meet pela conversa do cliente.
- Cada negociação aceita várias próximas ações, com prazos, responsáveis e lembretes individuais. O quadro destaca a mais próxima e a Agenda mostra todas.
- A atualização requer a migração 0165_lead_actions. A ação existente continua disponível.

## 1.13.6

- O funil de vendas ganhou cards mais compactos, com ajustes nos títulos de etapa, nomes, canais, valores, próximas ações e prazos.
- Na Agenda, os horários continuam em destaque e os títulos dos compromissos ficaram mais leves na grade e menores na lista.
- Atualize a imagem mantendo as configurações. Sem novas migrações em relação à 1.13.5.

## 1.13.5

- Os cards do funil exibem a foto de perfil de quem responde pela próxima ação ou, na ausência dessa pessoa, pela conversa. Se a foto não carregar, o card exibe as iniciais.
- Faça backup e atualize a imagem mantendo as configurações. Sem migração adicional em relação à 1.13.4.

## 1.13.4

- A equipe nativa recebe mensagens e recupera a fila após reinício mesmo sem agente externo. Confira os canais automáticos habilitados antes da atualização.
- Pedidos de atendimento humano identificados pelo roteador pausam o Copiloto. A equipe pode retomar a IA pelas opções da conversa.
- O roteamento filtra intenções pela disponibilidade, registra a origem e o destino e preserva a preferência por perfis elegíveis após publicação. Autorizações e resumos anteriores à revisão ficam de fora.
- Uma volta ao agente anterior é permitida. A segunda alternância consecutiva em 30 minutos encaminha à equipe.
- O laboratório diferencia envio, aprovação de ação, descarte e chegada de nova mensagem durante a revisão.
- Faça backup e atualize a imagem mantendo as configurações. Sem migração adicional em relação à 1.13.3.

## 1.13.3

- Os cards do Funil de vendas destacam conta e canal, valor, prioridade, próxima ação, prazo, responsável e sugestões da IA. A última mensagem da conversa é diferenciada da atividade da negociação.
- O menu agora usa “Funis de vendas” e “Agentes de IA”. Os links existentes continuam funcionando.
- O Financeiro separa cobranças canceladas e estornadas nos selos e filtros conforme o status recebido do Asaas.
- Faça backup e atualize a imagem mantendo as configurações de cada instalação. Sem novas migrações em relação à 1.13.2.

## 1.13.2

- Agenda com horários e títulos em destaque, contadores em telas estreitas, indicação de hoje e da seleção e atalho para a lista de compromissos.
- Contatos ocupa a altura disponível e identifica as etapas pelo funil. Propostas e Campanhas confirmam o descarte ao voltar à lista.
- Agentes e Laboratório distinguem simulação, aprovação e avaliação automática. Histórico, custos pendentes e falhas de geração têm informações mais precisas. O Laboratório continua em Agente.
- Revisão de formulários, diagnóstico de prospecção, mídia do Instagram, indicadores, configurações e janelas da caixa de entrada e tarefas.
- Atualize a imagem e mantenha as configurações de cada instalação. Faça backup antes de atualizar e execute as migrações pendentes até 0164 pelo inicializador padrão. Sem nova migração em relação à 1.13.1.

## 1.13.1

- O agente confere preço e prazo para o mesmo produto e revalida as fontes antes das ações e confirmações.
- Agendamentos e cobranças verificam a proposta enviada e a validade da confirmação.
- Resultados e Custos usam a mesma atribuição de ganhos e o mesmo extrato para o período escolhido. O proprietário pode conciliar reservas interrompidas após uma hora.
- Aplique a migração 0164 antes de iniciar o aplicativo. Para envios antigos, a última atualização é uma aproximação do horário de envio.

## 1.13.0

- Nova aba Custos com orçamento por empresa, canal e agente, alertas por faixa e projeção mensal.
- Reserva antes das chamadas, extrato por execução, conciliação manual de valores pendentes e exportação CSV.
- Retorno estimado sobre negociações ganhas com atribuição única. [Guia e limites](specs/161-agent-finance/spec.md).

## 1.12.0

- Bases por organização, departamento e agente, com revisão das atualizações de páginas públicas.
- Importação de PDFs digitalizados em português, busca por conceitos e consulta aos trechos usados na resposta.
- Conferência de valores e prazos com o catálogo e as propostas vigentes. [Guia de uso e limites](specs/160-knowledge/spec.md).

## 1.11.0

- Inteligência comercial com classificação revisável, objeções e histórico de fechamento por etapa.
- Recuperação por etapa e reativação de clientes com prévia, consentimento e intervalo entre campanhas.
- Propostas com múltiplos produtos, aprovação de descontos e recomendações complementares.
- Migrações 0158 a 0160, incluindo reparo das sequências de follow-up. [Guia](specs/159-commercial/spec.md).

## 1.10.0

- Supervisor de IA com auditoria por agente e canal, limites diários estimados e histórico de pareceres.
- Alertas de risco alto, pausa opcional e resolução registrada. Revisão das recomendações no Laboratório.
- Relatórios diários e semanais no fuso da empresa. Migrações 0156 e 0157. [Guia do Supervisor](specs/158-agent-supervisor/spec.md).

## 1.9.0

- Laboratório com cinco guias, jornadas de múltiplos agentes e histórico cifrado de comparações A/B.
- A publicação com canais automáticos exige aprovação dos cenários críticos de roteamento no rascunho atual, válida por 24 horas.
- Correções e dúvidas entram na fila de aprendizado. O proprietário revisa as sugestões e publica separadamente.
- Migrações 0154 e 0155. [Escopo e validação](specs/157-agent-lab/spec.md).

## 1.8.2

- Respostas fixas e ações diretas configuráveis nos destinos do fluxo.
- Anexos PDF com aprovação humana no WhatsApp.
- Duração e falhas por bloco, reavaliação sem efeitos e devolução segura para revisão.
- Correção da gravação de versões e decisões depois da leitura da ficha do contato.
- [Guia de configuração e piloto isolado](specs/156-agent-actions/spec.md).

## 1.8.1

- Ramificações em Canais e regras com condições encadeadas, validação e teste local.
- Permissões de ferramentas por destino e caminho percorrido no Laboratório e no histórico.
- Retornos persistentes para revisão da equipe. O vencimento não dispara mensagem. Requer a migração 0153.
- [Guia de configuração e operação](specs/155-agent-branches/spec.md).

## 1.8.0

- Fluxo de atendimento com ordem ajustável por arraste, teclado ou botões. Regras por prioridade comercial e encaminhamento direto para pessoas.
- Laboratório com comparação de dois perfis, critérios de regressão e prévia da busca nos documentos do agente.
- Resultados com revisão em lote, prioridades comerciais e custos por agente em CSV.
- Consulte [o guia de configuração e limites](specs/154-agent-flows/spec.md).

## 1.7.0

- Memória por contato revisada pela equipe, respostas em partes e modelo alternativo configurável.
- Planos de até cinco ações com aprovação conjunta e registro do progresso.
- Jornadas de teste com importação e exportação, supervisão de atendimentos e orçamento estimado por agente.
- Consulte [operação e limites](specs/153-agent-operations/spec.md). A atualização requer a migração 0152.

## 1.6.0

- Perfis com disponibilidade, limites, voz, fontes de conhecimento e permissões por ferramenta. Transferência para atendentes selecionados.
- Ações de CRM, propostas em rascunho, agendamento e cobrança de oferta autorizada mediante confirmação. As novas automações começam desativadas.
- Laboratório com conversa contínua, testes em lote e nota mínima por perfil. Resultados com consumo, tempo de resposta e satisfação.
- A imagem inclui ferramentas de extração de PDF e DOCX. Consulte [as políticas de operação](specs/152-agent-policies/spec.md).

## 1.5.0

- Central de agentes com regras por conexão, funil, etapa, horário e intenção. Transferências entre perfis e atendimento humano.
- Revisão de sugestões na conversa, simulação e comparação de versões no Laboratório. Histórico e indicadores por agente.
- A migração 0151 é aplicada na inicialização. A central começa desativada. Configure o provedor, publique as regras e confira o interruptor geral antes de atender.

## 1.4.1

- Organize o menu pessoal arrastando itens e separadores com o mouse, pelo toque ou pelo teclado.

## 1.4.0

- Central de configurações com busca, visão geral, ações pendentes, contas e filtros de módulos.
- Editor de login com prévia, ícones, imagens e cores. Preferências pessoais de avisos e histórico de alterações.
- Dados de empresa, campos de cadastro, origens complementares, departamentos, sessões e consumo estimado de IA.
- Aplique a migração 0150 antes de executar a nova versão. Os contêineres fazem isso na inicialização.

## 1.3.12

- Os avisos de leads, vínculos, menções, tarefas, ofertas e follow-ups ficam em cascata. Use o contador para expandir a lista e abrir ou dispensar cada aviso.
- As entradas no funil mostram o contato, o funil e a cor da etapa. Inclui as mudanças de Configurações da versão 1.3.11.
- Atualize a imagem mantendo o banco e os volumes existentes. Nenhuma migração adicional.

## 1.3.11

- Atualizamos a navegação das Configurações, o painel de canais e as telas de WhatsApp oficial, Instagram, Messenger, TikTok, Zernio e IA.
- As redes sociais conectadas ganham atalhos no menu. Use o Zernio para localizar e conectar outras contas.
- O proprietário pode reutilizar as chaves de contas conectadas ao Zernio na mesma organização. A tela identifica cada chave pelos quatro últimos caracteres.
- Mantivemos o ícone de contorno do Instagram no menu lateral.
- Atualize a imagem mantendo o banco, as chaves de criptografia e os volumes existentes. Nenhuma migração adicional.

## 1.3.10

- O ícone do Instagram no menu lateral acompanha o traço, o tamanho e a cor dos demais atalhos, tanto no menu aberto quanto no recolhido.
- Atualize a imagem mantendo o banco e os volumes existentes. Nenhuma migração adicional.

## 1.3.9

- A tela Conexões do WhatsApp reúne busca, configuração por conta, catálogo, cadastro e atualização de credenciais.
- Gerencie as conversas liberadas em uma janela com busca por nome ou telefone e dez contatos por página. As ações da conta ficam alinhadas à direita.
- Ao salvar a sincronização seletiva ou de contatos cadastrados, é possível confirmar a desativação dos grupos na mesma operação. O histórico é preservado.
- Atualize a imagem mantendo o banco e os volumes existentes. Nenhuma migração adicional.

## 1.3.8

- Cada conta Uazapi pode receber todas as conversas, apenas as de contatos cadastrados ou apenas as liberadas por comando pelo WhatsApp. O proprietário pode escolher etapa, responsável e IA e pausar a sincronização pelo painel.
- Aplique a migração 0149 pelo inicializador normal da imagem, preservando banco e volumes. Contas existentes permanecem em modo completo. Antes de vincular um número pessoal, escolha o modo seletivo. O destinatário vê os comandos enviados.
- O filtro atua na entrada de novas mensagens e não apaga o histórico. A mudança de modo remove as liberações anteriores.

## 1.3.7

- O Financeiro agora alinha cliente, valor, vencimento, origem, situação e ações em uma linha por cobrança nas telas largas. Em telas menores, os dados se reorganizam para facilitar a leitura.
- Atualize a imagem preservando o banco e os volumes atuais. Não há novas migrações.

## 1.3.6

- Quando houver mais de um cadastro ativo no Asaas para o mesmo CPF ou CNPJ, escolha o pagador ao emitir a cobrança ou criar a assinatura. O CRM reutiliza a escolha nas próximas cobranças da mesma organização e ambiente.
- Para uma cobrança em preparação, use Retomar emissão e envio no histórico da conversa. O CRM confere o documento novamente e mantém a tentativa original. Os demais cadastros e faturas no Asaas permanecem intactos.
- Atualize a imagem preservando o banco e os volumes atuais. Não há novas migrações.

## 1.3.5

- Na caixa de entrada do WhatsApp, use Cobrar ou Comercial → Ver cobranças mesmo em contatos sem negociação. Confirme a criação da negociação antes de preencher a cobrança. Consultar o histórico financeiro mantém as negociações removidas fora do funil.
- O cadastro de contatos aceita nome e WhatsApp com a etapa padrão. O formulário orienta a corrigir ou limpar um e-mail inválido.
- Nova conversa abre o editor completo do WhatsApp e reaproveita o histórico. Para um número novo, o CRM salva o contato ao abrir a conversa, sem enviar mensagens.
- Atualize a imagem preservando o banco e os volumes atuais. Não há novas migrações.

## 1.3.4

- Todas as tarefas passa a abrir por padrão e exibe e conta apenas as pendentes. Consulte o histórico em Concluídas.
- As subtarefas aparecem em ordem de prazo sob a tarefa principal, com progresso e opção de recolher o grupo. A lista permite concluir e reabrir tarefas. O botão Voltar às tarefas segue o padrão do CRM.
- Remover do funil fica ao final das guias Atendimento, Comercial e Ficha e Notas da negociação, com confirmação.
- Atualize a imagem mantendo o banco e os volumes atuais. Não há novas migrações.

## 1.3.3

- O CRM avisa quando uma negociação entra no funil e permite abri-la pelo alerta ou por Meu dia. Mudar de etapa no mesmo funil não repete o aviso.
- Administradores autorizados recebem um atalho para revisar envios de formulários com contatos conflitantes. A leitura é individual e a resolução remove a pendência de toda a equipe.
- Atualize a imagem preservando o banco e os volumes. A migração 0148 cria os avisos e inclui revisões pendentes, sem emitir alertas retroativos para negociações já existentes.

## 1.3.2

- Na lista de formulários, o nome recebe sublinhado e a cor de destaque ao passar o mouse ou navegar pelo teclado. O fundo colorido permanece apenas no ícone.
- Atualize a imagem mantendo o banco e os volumes atuais. Não há novas migrações.

## 1.3.1

- Em Seus formulários, a lixeira permite excluir um formulário e suas respostas após confirmação. Os contatos e as negociações permanecem no CRM. Se o formulário mudar ou receber novas respostas, atualize a lista antes de confirmar.
- O botão Voltar aos formulários segue o padrão do CRM e mantém o aviso de alterações não salvas.
- Atualize a imagem mantendo o banco e os volumes atuais. Esta versão dispensa novas migrações.

## 1.3.0

- Formulários ganha um construtor visual com modelos, rascunhos, publicação por link ou incorporação, captura de campanhas e acompanhamento de respostas e negociações. Os webhooks existentes continuam disponíveis em Integrações.
- Configure o destino no funil, o responsável fixo ou em rodízio e o prazo da próxima ação. O botão opcional de WhatsApp permite ao visitante iniciar a conversa.
- Administradores podem renomear o funil pelo Pipeline ou em Funis e conversões. O seletor exibe o nome completo e os filtros se adaptam à largura disponível.
- Atualize a imagem e mantenha o banco e os volumes atuais. Na inicialização, a migração 0147 adiciona as definições e o histórico de respostas de formulários. Veja docs/formularios.md.

## 1.2.38

- O contador de mensagens não lidas exibe o contorno inteiro no menu recolhido.

- Na guia Aguardando, o rótulo e o seletor de SLA ficam alinhados em um único campo com destaque para o filtro ativo.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.37

- No celular, o cabeçalho ganha espaço sob a barra do sistema, o menu mostra só a marca e os atalhos da resposta ficam na mesma linha.

- A lista de campanhas reúne situação, conexão, horário, indicadores e ações em linhas adaptadas à tela.

- Campanhas permite inserir variáveis de contato, CRM e WhatsApp em mensagens, variações, retornos e parâmetros de modelos. A prévia usa dados de exemplo e o envio preenche os valores por destinatário.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.36

- Campanhas permite revisar contatos pendentes e registrar autorizações existentes com origem e data, inclusive ao importar CSV. Descadastros prevalecem nas duas grafias de celular brasileiro.
- O cadastro por link permite aceitar campanhas. A conversa permite inserir um pedido de autorização e reconhecer a resposta explícita.
- Inclui as melhorias do Instagram da versão 1.2.35. Recompile a aplicação. Sem alteração de banco.

## 1.2.35

- A nova conversa do Instagram busca perfis das conversas, permite responder em privado a comentários elegíveis e abre perfis externos pelo nome de usuário.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.34

- A busca de contato e o recebimento de mensagens reconhecem celulares brasileiros com e sem o nono dígito na mesma conexão. Históricos anteriores permanecem preservados.
- A nova conversa mostra a bandeira do Brasil junto ao DDI +55 e usa um botão quadrado com cantos suavizados na Caixa de entrada.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.33

- Identificamos o CRM na consulta à BrasilAPI para corrigir a busca por CNPJ na ficha e no link de cadastro.
- Editar contato e Solicitar dados permanecem lado a lado ao abrir o link de cadastro.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.32

- A Caixa de entrada permite iniciar uma conversa pelo número do WhatsApp e localizar conversas do Instagram pelo nome. Ícones dos canais unificados.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.31

- Os botões Editar contato e Solicitar dados ficam alinhados nos detalhes da conversa, inclusive fora da janela de resposta.
- A caixa de e-mail mostra o total de mensagens por pasta e permite esvaziar a lixeira do CRM com confirmação por conta ou em todas as contas acessíveis.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.30

- No Pipeline, a contagem de negociações e a opção de limpar filtros ficam antes da divisória das ações na barra de filtros do desktop.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.29

- O Pipeline aplica a cor escolhida em cada etapa ao fundo da coluna, cabeçalho, ícone e contador. Os cards mantêm o fundo do tema.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.28

- Em Configurações > Marca, envie a logo horizontal e o ícone separadamente e confira a prévia do menu aberto e recolhido.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.27

- O toque no perfil abre as opções da conta no menu lateral do celular. O perfil fica visível durante a rolagem das seções.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.26

- Padroniza cadastro e recuperação de senha com a tela de login e inclui máscaras de telefone, CPF e CNPJ nos formulários.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.25

- Compacta a faixa de espera no celular e ajusta os atalhos da guia Integrações nos detalhes da conversa.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.24

- Atualiza o visual da Prospecção, com filtros adicionais recolhíveis, cartões de empresas mais compactos e ações agrupadas na ficha.
- Padroniza busca, abordagens, resultados e configurações do módulo. Recompile a aplicação. Sem alteração de banco.

## 1.2.23

- Reorganiza a caixa de entrada com filtro por canal, tempos de espera compactos e ações rápidas nos detalhes da conversa.
- Integra as abas de resposta e nota ao editor e destaca as notas internas com um aviso de privacidade.
- A atualização desde a 1.2.13 também inclui o novo padrão visual do Meu dia, navegação e campanhas, atalhos do Pipeline e identificação das etapas por cor e emoji.
- A imagem aplica automaticamente a migração 0146 na inicialização. Ela adiciona duas colunas opcionais às etapas existentes.

## 1.2.22

- O menu da conta acompanha o tema do CRM e exibe a foto ou as iniciais do usuário no cabeçalho.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.21

- Reordena os indicadores do Pipeline para exibir Em aberto, Ações atrasadas e Valor em aberto.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.20

- Agrupa Follow-up e Etapas na barra de filtros do Pipeline. Em espaços menores, os dois atalhos ficam em Ações.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.19

- Posiciona as ações do Pipeline antes dos indicadores e alinha os três cards à direita em telas amplas.
- Recompile a aplicação. Sem alteração de banco.

## 1.2.18

- Padroniza a criação e edição de campanhas, agrupa os filtros de público e identifica a etapa selecionada no resumo.
- Exibe a cor da etapa do funil em Conversas, Contatos, negociações, Follow-up e regras do Instagram.
- Recompile a aplicação. Usa a coluna de cor existente, sem migração adicional.

## 1.2.17

- Agrupa as ações do Pipeline à direita e separa os indicadores em telas menores. Destaca Gerenciar etapas e mantém o acesso ao construtor de follow-up.
- Recompile a aplicação. Sem alterações de banco.

## 1.2.16

- Compartilha o padrão visual do Meu dia entre indicadores, painéis, navegação, filtros e diálogos da área interna. Mantém os temas da conta e as ações de cada módulo.
- Recompile a aplicação para atualizar os estilos. Esta alteração visual dispensa migração adicional.

## 1.2.15

- Permite escolher cor e emoji por etapa no pipeline e restaurar o padrão. Integra o Follow-up ao acompanhamento da negociação e simplifica o cabeçalho do quadro.
- Aplique a migração 0146 antes de iniciar a nova versão. A imagem aplica a migração na inicialização e preserva as etapas existentes.

## 1.2.14

- Organiza o rodapé do menu expandido com controle de som separado e acesso à conta pelo avatar e nome. Preserva a navegação compacta.
- Atualização sem migrações adicionais. Recompile a aplicação para aplicar o novo visual.

## 1.2.13

- Corrige a preparação do ambiente de teste no Windows: o script local agora encontra o OpenSSL do Git for Windows quando ele não está no PATH.
- Documenta o uso de `curl.exe` no PowerShell e alinha o pnpm local à versão fixada em `package.json` (`corepack enable`).
- Atualização sem migração de banco.

## 1.2.12

- Disponibiliza Agenda, Cobranças Asaas, conexões Uazapi e canais sociais por padrão nos perfis gerenciados do Dokploy.
- Mantém os valores individuais definidos no ambiente da instalação, as permissões do CRM e a ativação dos módulos opcionais.

## 1.2.11

- Adiciona o módulo SLA e Tempo de Resposta, com metas por canal e equipe, horário comercial e feriados.
- Integra os prazos à Caixa de entrada e ao Meu dia. Resultados mostra agilidade por atendente, respostas da Elo e conversão por prazo.
- Aplica a migração 0145 para salvar metas, transferências e encerramentos. O módulo é ativado individualmente em Configurações.

## 1.2.10

- Confere no Instagram comentários que a integração informa estarem indisponíveis e sincroniza a lista do CRM quando a ausência pode ser verificada.
- Permite retirar o comentário apenas da lista do CRM quando o provedor não confirmar a exclusão, preservando o histórico da automação.
- Atualização sem migração de banco.

## 1.2.9

- Alinha as ações de edição de automações do Instagram e evita submeter o formulário antes do carregamento do editor.
- Corrige a confirmação de exclusão de comentários e só remove o comentário da caixa do CRM após confirmação da integração.
- Atualização sem migração de banco.

## 1.2.8

- Preserva a seleção de todas as publicações ao editar e republicar uma automação do Instagram.
- Usa o tom da marca nas regras ativas, na galeria e nas respostas públicas.
- Atualização sem migração de banco.

## 1.2.7

- Melhora os cartões de regras, a galeria e a visualização dos comentários do Instagram.
- Adiciona publicação direta no editor e resume o engajamento em Resultados com acesso ao Direct na Caixa de entrada.
- Corrige o foco no campo de nota interna ao abrir o compositor pelo painel de grupos do WhatsApp.
- Atualização sem migração de banco.

## 1.2.6

- Organiza responsável e visibilidade no painel de grupos do WhatsApp.
- Adiciona lista pesquisável de participantes e atalhos para silenciar o grupo e escrever notas internas.
- Atualização sem migração de banco.

## 1.2.5

- Organiza o Instagram em Automações, Comentários e Resultados, com galeria de posts, Reels e Stories, prévia de mídia e link para a publicação.
- Sincroniza comentários e respostas do post escolhido, adiciona moderação e permite controlar a repetição da campanha por conta e pessoa. As regras existentes continuam limitadas a um disparo por pessoa até serem editadas.
- Adiciona atendimento humano, sugestões com revisão e resposta automática por publicação. Respostas e menções em Stories aparecem com acesso ao Direct quando a conexão envia o evento.
- A migração é aplicada ao iniciar o CRM e preserva o histórico das automações.

## 1.2.4

- Adiciona Automações de Instagram ao menu principal e abre o módulo em uma tela própria.
- Organiza a fila de comentários com fotos de perfil disponíveis, filtro de respostas e publicação inline. A Caixa de entrada do Instagram ganha um atalho para essa fila.
- A migração preserva o histórico e passa a guardar as fotos recebidas da integração e o texto das novas respostas confirmadas.

## 1.2.3

- Exibe nomes nas menções de grupos do WhatsApp e permite selecionar participantes pelo `@` no compositor. O CRM envia a marcação pela Uazapi e aproveita os nomes do grupo e das mensagens recebidas.
- Adiciona variáveis de nome, usuário, conta e automação aos textos do Instagram, com prévia e alternativa para dados ausentes.
- A atualização aplica as migrações automaticamente. Conversas, mensagens e automações existentes são preservadas.

## 1.2.2

- Corrige a renderização das guias Comentários e Resultados com registros carregados do banco.
- Adiciona resultados por automação e período, identificação de quem respondeu ao Direct e acesso à conversa na Caixa de entrada.
- Atribui respostas a partir das mensagens já registradas, inclusive as que não contêm palavras-chave. Atualização sem migração de banco.

## 1.2.1

- Separa os grupos de WhatsApp em uma guia exclusiva da Caixa de entrada, com ordenação pela última mensagem e busca restrita à guia.
- Adiciona controle de som geral, por tipo de conversa e por conversa. Por padrão, grupos recebem avisos silenciosos.
- Atualização sem migração de banco.

## 1.2.0

- Adiciona o módulo Automações de Instagram para contas conectadas pela Meta oficial ou Zernio.
- Configura gatilhos por publicação e palavra-chave, respostas públicas e privadas, entrada em um funil e movimentação por resposta no Direct. A equipe pode acompanhar comentários, falhas e ações no funil.
- A migração preserva conexões, conversas e negociações existentes. Depois de ativar o módulo, conecte ou confira a conta e sincronize os comentários.

## 1.1.0

- Adiciona o módulo Zernio ao catálogo para habilitar Instagram, Messenger, TikTok e a caixa de outras redes por organização. A ativação reutiliza as configurações e credenciais existentes.
- Permite habilitar conversas em grupo por conexão Uazapi. Novas mensagens aparecem na caixa de entrada com o autor disponível e podem ser respondidas pela equipe.
- Atualize preservando os volumes. A migração é automática e deixa os grupos desativados nas conexões existentes.

## 1.0.128

- Inicia a série `MAIOR.MENOR.CORREÇÃO` do WordPane CRM como sucessora da `2.12.1-br.128`.
- Publica a imagem com a tag `1.0.128` e mantém o histórico das versões anteriores. A transição de numeração preserva os volumes e não adiciona migrações ao banco do CRM.

## 2.12.1-br.128

- Corrige a distribuição por digest no Dokploy com um perfil separado para baixar a imagem do CRM sem tentar compilá-la. A Elo mantém seu processo de build e os volumes da instalação continuam vinculados.

## 2.12.1-br.127

- O Compose das instalações gerenciadas aceita a imagem do CRM fixada por digest.
- O workflow de release pode enviar o digest e o commit validados à WordPane Plataforma para distribuição em lotes.
- A distribuição exige a integração de versões configurada na plataforma. Atualize preservando os volumes.

## 2.12.1-br.126

- A lista de tarefas mostra o título da tarefa principal junto da subtarefa para quem pode acessar as duas.
- O painel de subtarefas marca as concluídas com um título riscado e o status Concluída.
- Atualize a imagem preservando os volumes. Esta versão não adiciona migrações.

## 2.12.1-br.125

- Aceita a resposta JSON nula da Uazapi quando a instância ainda não tem webhooks, permitindo concluir o cadastro após o pareamento.
- Atualize a imagem preservando os volumes. Para uma conexão que já foi salva parcialmente, clique em Verificar conexão nos ajustes da Uazapi.

## 2.12.1-br.124

- A tela de instalação inicial segue o layout de tela cheia do login, com formulário acessível e orientação para localizar o código de instalação.
- O Compose de novas instalações contratadas aceita a rede isolada adicionada pelo Dokploy.
- Atualize a imagem para esta versão ou refaça o deploy a partir da branch principal no Dokploy, preservando os volumes da instalação.

## 2.12.1-br.123

- Adiciona a opção `CRM_STRICT_BROWSER_AUTH=true` para isolar os cookies de sessão do CRM e do portal por host e verificar a origem de alterações autenticadas.
- A opção exige a origem HTTPS definida em `APP_BASE_URL`. Ao ativá-la, a equipe e os clientes precisam entrar novamente.

## 2.12.1-br.122

- O Compose de autodeploy para Dokploy gera segredos na primeira instalação e os reutiliza em um volume persistente. Consumidores continuam isolados e as instalações existentes exigem os valores originais.

## 2.12.1-br.121

- Elo é o nome da agente no CRM, no atendimento e nos guias de configuração. A migração 0138 atualiza os perfis com o nome anterior e os perfis padrão sem personalização.

## 2.12.1-br.120

- Nova automação abre o construtor em uma tela própria e exibe a seleção de funil e etapa acima do fluxo.

## 2.12.1-br.119

- Follow-up abre na guia Construtor para quem gerencia automações. Fila de retornos e Histórico aparecem em seguida.
- A lista de automações abre cada cadência em um construtor próprio e preserva o filtro por funil ao voltar.
- A migração 0137 cria as tabelas de automações e retornos no início da aplicação.

## 2.12.1-br.118

- Subtarefas permitem selecionar o lembrete antes de salvar e alinham os campos de responsável, prazo e lembrete.
- Inclui Projetos com tarefas por etapa, tarefas recorrentes e múltiplos responsáveis, e Agro com propriedades, catálogo e cotações.
- Integra o catálogo Uazapi a Propostas, Agro, Cardápio e carrosséis. Organiza os módulos por nome e exibe registros de negócios na conversa.
- Amplia Advocacia com DJEN e DataJud, adiciona pedidos de lojas e produtos digitais e reorganiza o portal, a agenda pública e a Área de clientes da WordPane.
- A implantação aplica as migrações do CRM 0125 a 0136 ao iniciar a aplicação.

## 2.12.1-br.117

- Permite escolher o lembrete ao criar uma subtarefa e indica quando o prazo precisa ser preenchido.
- A lista de subtarefas oferece uma opção de tentar novamente após falha de carregamento.

## 2.12.1-br.116

- Catálogo nativo Uazapi por conexão WhatsApp Business, com consulta e publicação de produtos de Propostas, Agro e Cardápio e Pedidos.
- Seleção de produtos para carrosséis em conversas, mensagens agendadas, modelos e campanhas Uazapi.

## 2.12.1-br.115

- Configurações ordena os módulos ativos e os disponíveis para ativar pelo nome em português.

## 2.12.1-br.114

- Agro em Negócios com propriedades, contatos, cultura, safra e atalhos para conversar e planejar visitas.
- Catálogo compartilhado com Propostas, cotações vinculadas à propriedade e seleção de produtos para carrosséis Uazapi.
- A migração cria as tabelas do Agro e acrescenta um vínculo opcional às propostas existentes.

## 2.12.1-br.113

- Advocacia consulta publicações do DJEN por processo, OAB com UF ou nome da parte e permite registrá-las no histórico do caso.
- Os módulos de negócios compartilham as guias, os cabeçalhos, os indicadores e a rolagem do padrão visual de Projetos.

## 2.12.1-br.112

- Atendimento do portal ganha rolagem, lista de acessos paginada e filtro pelo contato ao abrir a partir da conversa.

## 2.12.1-br.111

- Aparência ganha temas, fontes, fundos para conversas e a opção de manter somente a faixa de clientes aguardando.
- Marca permite editar a mensagem de boas-vindas do portal e pré-visualizar a aba do navegador. Os cards da Agenda ganham um fundo suave baseado no tipo de compromisso.

## 2.12.1-br.110

- Renova o login e a visão do cliente no portal e reorganiza a área interna de atendimento, acessos e convites.

## 2.12.1-br.109

- Área de clientes da WordPane com consulta por categoria e filtros, conversão manual de mensagens em tickets e abertura automática opcional após tempo sem resposta.

## 2.12.1-br.108

- Pedidos de lojas e compras de produtos digitais abrem em uma janela de consulta na conversa, com filtros, busca, paginação e seleção de dados para o rascunho da resposta.

## 2.12.1-br.107

- Projetos deixa de exibir a etiqueta Negócios em Configurações → Módulos.

## 2.12.1-br.106

- Projetos usa o fundo padrão dos módulos, com destaque nos cabeçalhos e estados.

## 2.12.1-br.105

- Projetos ganha uma revisão visual da carteira, das guias e dos diálogos. As tarefas mostram prazo e responsáveis na guia Tarefas e nas etapas.

## 2.12.1-br.104

- Projetos exibe tarefas por etapa em lista e quadro, com prazo e movimentação. O histórico abre com datas no fuso da empresa.

## 2.12.1-br.103

- Tarefas recorrentes com antecedência e lembretes, responsáveis adicionais e controle das próximas ocorrências.

## 2.12.1-br.102

- Adiciona Projetos como módulo independente. Reaproveita contas e entregas de Agências e integra propostas aceitas, tarefas, agenda, Meu dia, conversas e portal.
- Inclui modelos de etapas, quadro de acompanhamento, horas e custos, links, histórico e cotas mensais de manutenção compartilhadas por conta.

## 2.12.1-br.101

- Adiciona Vendas para retomar no Meu dia, com orçamentos sem resposta, propostas perto da validade e cobranças pendentes após o aceite.
- O vendedor pode preparar uma resposta editável ou criar uma tarefa vinculada. O Meu dia avisa quando uma cobrança acompanhada é confirmada, e Resultados mostra negociações retomadas e valores confirmados no período.

## 2.12.1-br.100

- Separa o fechamento com e sem convite de avaliação na Caixa de entrada e simplifica o texto do convite.
- A confirmação de resolução da Área de clientes é opcional, com tempo de espera configurável. Ela respeita a pausa da IA, o atendimento humano e a atividade recente na conversa.

## 2.12.1-br.99

- Simplifica o agendamento público: mostra somente as datas com disponibilidade e agrupa os horários do dia escolhido por período.

## 2.12.1-br.98

- Redesenha a página pública de agendamento com calendário semanal, horários selecionáveis, confirmação da reserva e uma visão diária no celular.

## 2.12.1-br.97

- Adiciona a Greenn em Lojas integradas → Produtos digitais. O webhook recebe mudanças de venda e assinatura e usa o mesmo card de pedidos nas conversas.
- A migração é aditiva. Use o Webhook Token e configure o endereço de entrega nos produtos da Greenn.

## 2.12.1-br.96

- Adiciona Hotmart, Kiwify, Eduzz, Monetizze, Cakto e Perfect Pay em Lojas integradas → Produtos digitais.
- Recebe eventos autenticados de compras e assinaturas e exibe os registros no painel Pedidos da conversa. O comprador pode ser associado por telefone, e-mail ou documento sem conflitos.
- A migração aditiva é aplicada ao iniciar o CRM. Configure o webhook de cada plataforma na conta do vendedor.

## 2.12.1-br.95

- Organiza a lista de casos de Advocacia em linhas com situação compacta, informações do cliente e acesso direto à ficha.
- Mostra registros dos oito módulos de negócios no painel Detalhes da conversa, agrupados por módulo e limitados aos vínculos do cliente e às permissões do atendente.

## 2.12.1-br.94

- Adiciona o módulo Lojas integradas para consultar pedidos de Nuvemshop, WooCommerce, Shopify, Shopee, Mercado Livre, Loja Integrada e Yampi no painel Detalhes da conversa.
- Exibe pagamento, entrega, itens e rastreio quando a loja fornece esses dados. O vínculo usa o telefone disponível ou confirmação por um administrador.
- A migração aditiva é aplicada ao iniciar o CRM. Ative em Configurações → Módulos e use credenciais com permissão de leitura para cada loja.

## 2.12.1-br.93

- Organiza Advocacia em seções por caso com vários processos, central de prazos com revisão, checklist de documentos no portal, minutas, assinaturas, horas e despesas.
- Integra prazos à Agenda e ao Meu dia, e adiciona indicadores jurídicos em Resultados.
- Adiciona a consulta manual do DataJud e o envio para assinatura pela Autentique após configurar as credenciais.
- A migração aditiva é aplicada no arranque. Os prazos e as referências já cadastrados são preservados.

## 2.12.1-br.92

- Adiciona o módulo Avaliações de atendimento, com convite no fechamento de conversas de WhatsApp, lista de notas de 1 a 5 e comentário opcional por link.
- Inclui indicadores por atendente e tipo de atendimento, filtros por conexão e acompanhamento de notas baixas em Resultados.
- A migração aditiva é aplicada ao iniciar o CRM. O envio automático começa desativado e pode ser configurado em Configurações → Módulos.

## 2.12.1-br.91

- Destaca o responsável pelo atendimento e a próxima ação no painel Detalhes da Caixa de entrada.

## 2.12.1-br.90

- Marca cada mensagem recebida como lida ao abrir seu conteúdo na Caixa de e-mail. Mensagens recolhidas conservam seu estado e a pasta Não lidos é atualizada.
- Ao reiniciar, uma migração guarda o estado de leitura por mensagem e preserva as conversas já marcadas como não lidas.

## 2.12.1-br.89

- Permite ativar a assinatura do atendente nas respostas de texto de cada conversa.
- Adiciona ritmo natural configurável para as respostas de texto da IA, com pausa curta e revalidação do atendimento antes do envio.
- Ao iniciar, aplica migrações aditivas à conversa e ao perfil do agente.

## 2.12.1-br.88

- Exibe mensagens interativas, agenda e cobrança na barra de resposta quando disponíveis, com o mesmo layout em produção e na demonstração.

## 2.12.1-br.87

- Formatação nativa nas mensagens de WhatsApp nos compositores do CRM.
- Editor visual de descrições e comentários de tarefas, com suporte a títulos, listas, citações, sublinhado e menções.
- Data de nascimento em um campo ao lado do CPF, com ano opcional.
- Ao iniciar o contêiner, a migração acrescenta campos opcionais para a formatação de tarefas. As descrições e os comentários em texto puro continuam disponíveis.

## 2.12.1-br.86

- Agenda botões e carrosséis nas conversas do WhatsApp conectadas pela Uazapi.
- Mantém o tipo de conteúdo no histórico e mostra o status na Agenda.

## 2.12.1-br.85

- Permite gravar ou anexar um áudio para envio agendado por WhatsApp na Agenda da conversa.
- Exibe o agendamento de áudio no histórico da conversa e acompanha o status na Agenda.

## 2.12.1-br.84

- Padroniza a navegação, os indicadores e as seções dos oito módulos de negócios.
- Ajusta o layout de filtros, agendas e fila de pedidos para diferentes larguras.

## 2.12.1-br.83

- Adiciona o módulo Cardápio e Pedidos com lojas públicas, tamanhos e adicionais, checkout, retirada, entrega e fila de cozinha.
- Integra Pix via Asaas, carrinhos da NEA, atualizações por WhatsApp e indicadores de pedidos.
- Adiciona conector iFood para configuração e homologação, desabilitado por padrão.
- Inclui Portal do cliente, novo PDF de propostas e melhorias no cadastro do cliente dentro da proposta.
- Inclui Academias, Agências, Estéticas, Barbearias, Pet shops, Clínicas e Advocacia como módulos ativáveis.
- Acrescenta automação de aniversários, login em tela cheia, recuperação de senha e entrada por código de e-mail quando habilitada.
- Inclui melhorias na Caixa de entrada, na NEA e em Integrações e IA.

## 2.12.1-br.82

- Adiciona Advocacia com triagem, revisão de conflitos, casos, documentos, permissões e portal.
- Integra Advocacia com conversas, e-mail, Pipeline, Propostas, Financeiro, Agenda, Meu dia e Tarefas.
- Identifica os sete módulos setoriais com a etiqueta Negócios.

## 2.12.1-br.81

- Adiciona Agências, Estéticas, Barbearias, Pet shops e Clínicas como módulos ativáveis.
- Integra os registros dos nichos com contatos, Agenda e Portal do cliente, conforme as permissões de cada fluxo.
- Ajusta o espaçamento dos filtros de Assinaturas no Financeiro.
- As migrações desta versão são aditivas. Os módulos começam desativados.

## 2.12.1-br.80

- Adiciona data de nascimento opcional e automação de aniversário com Meu dia, tarefas e WhatsApp autorizado.
- Adiciona Academias com unidades, planos, matrículas, recorrência, aulas experimentais, turmas, vagas, frequência e check-in por QR Code.
- Integra turmas com Agenda, matrículas com Pipeline e Financeiro, e reservas com o Portal do cliente.
- A migração 0109 adiciona as tabelas de academias e a automação de aniversários. Academias e envio de felicitações começam desativados.

## 2.12.1-br.79

- Adiciona o módulo Portal do cliente com acesso por convite e código de e-mail, solicitações com anexos, financeiro, propostas, serviços e atualização de cadastro.
- Vincula solicitações a tarefas internas e envia avisos de atendimento pelo SMTP configurado no CRM.
- Redesenha a seção Cliente do editor e o PDF comercial das propostas.
- A migração 0108 cria o armazenamento do portal. Habilite o módulo e configure o SMTP para entregar os convites.

## 2.12.1-br.78

- Corrige a abertura de Integrações e IA ao exibir datas de sincronização da Caixa de e-mail e de briefings da Prospecção.

## 2.12.1-br.77

- Permite personalizar a descrição do CRM na aba do navegador e nos metadados da página e do aplicativo instalado.

## 2.12.1-br.76

- Adiciona a opção de entrar com código enviado por e-mail quando o proprietário a habilita nas configurações SMTP.
- A migração cria o armazenamento de códigos de uso único e mantém a opção desativada nas instalações existentes.

## 2.12.1-br.75

- Reabre a conversa após um envio da equipe e atualiza a Caixa de entrada, mantendo o atendimento com o responsável atual.
- Exibe o link de recuperação de senha no login e orienta o usuário quando o envio de e-mail ainda não está configurado.

## 2.12.1-br.74

- Redesenha o login em tela cheia no desktop, com apresentação do CRM à esquerda e formulário de acesso à direita. No celular, prioriza o formulário e usa a marca configurada.

## 2.12.1-br.73

- Adiciona regras de cotação da NEA por funil, com registro da mensagem do cliente, identificação de produto, tarefa comercial e rascunho de proposta para revisão.
- Acrescenta o copiloto de atendimento à Caixa de entrada para preparar respostas e retomadas editáveis.
- Reúne conexões, permissões e acesso externo em Configurações → Integrações e IA.
- Mostra cotações para revisar, rascunhos da NEA e negociações sem próximo passo com prazo no Meu dia.
- A atualização aplica automaticamente a migração que registra as execuções do fluxo de cotação e corrige o formato de regras já salvas.

## 2.12.1-br.72

- Adiciona a pesquisa de empresas e o briefing comercial na Prospecção, com fatos referenciados, perguntas e hipóteses ligadas ao serviço da abordagem.
- Compartilha o histórico com a negociação vinculada no Pipeline e usa as credenciais e os limites de pesquisa do Apify já configurados no módulo.
- A atualização aplica a migração do histórico de briefings no início do serviço.

## 2.12.1-br.71

- Reúne pendências urgentes, propostas e cobranças no Meu dia com atalhos aos registros e ao Financeiro filtrado.
- Acrescenta propostas, campanhas e e-mails previstos ao Planejamento e permite alternar entre pendências pessoais e da equipe conforme as permissões.

## 2.12.1-br.70

- Redesenha os cards das conversas da Caixa de entrada com prévia em destaque, etapa e conexão na mesma linha e indicador de conversa fixada no avatar.

## 2.12.1-br.69

- Redesenha os Detalhes das conversas no padrão visual do Meu dia, com atalhos de cadastro e estado do atendimento em destaque.
- Mostra o prazo e o responsável pela próxima ação e reúne as ações comerciais em uma seção de negociação recolhível.
- Adiciona um atalho para a Agenda da conversa no painel de Detalhes.

## 2.12.1-br.68

- Exibe na Agenda a validade de propostas enviadas, o início programado ou o primeiro disparo de campanhas, e-mails agendados e retornos de prospecção antes da conversão em negociação.
- Inclui filtros e atalhos para os registros de origem, conforme o acesso aos módulos.

## 2.12.1-br.67

- Atualiza a navegação e a lista da Caixa de e-mail, com o indicador da conversa separado da caixa de seleção.
- Organiza as mensagens em uma linha do tempo recolhível e identifica as respostas pela referência registrada.
- Exibe todos os filtros de situação da Caixa de entrada sem rolagem horizontal e com navegação pelo teclado.

## 2.12.1-br.66

- Corrige o contraste do cabeçalho da edição de tarefas e organiza dados, planejamento, vínculos e ações em cartões responsivos no padrão do Meu dia.
- Redesenha a lista e os detalhes das tarefas com linha do tempo, cartões de resumo e comentários no padrão do Meu dia.
- Ajusta o contraste do selo “Sem conjunto de dados” em Conversões de anúncios.

## 2.12.1-br.65

- Leva a identidade visual do Meu dia à Caixa de entrada, à Caixa de e-mail e aos módulos do CRM, com cabeçalhos, ações e diálogos adaptados ao contexto de cada tela.
- Atualiza a tela de login, os fluxos de acesso e instalação e os modelos de e-mail de conta e de teste SMTP.
- Atualização compatível com a instalação e as configurações existentes, sem migração de banco de dados nesta versão.

## 2.12.1-br.64

- Redesenha o Meu dia para destacar prioridades, agenda e os próximos compromissos nos três períodos.
- Atualiza o visual das integrações e padroniza diálogos e confirmações da Caixa de entrada, Agenda, Agente e Configurações.

## 2.12.1-br.63

- Unifica cabeçalhos, navegação, listas, formulários e diálogos dos módulos no padrão visual do Pipeline e de Contatos.
- Aplica a mesma identidade aos fluxos de acesso, instalação, cadastro e faturamento.

## 2.12.1-br.62

- Corrige o arraste dos cartões do Pipeline dentro da mesma etapa e mantém a ordem ao recarregar o quadro.

## 2.12.1-br.61

- Reorganiza a listagem de Contatos, seus filtros, ações e ficha de cadastro.
- Padroniza as janelas de Contatos e do Pipeline, incluindo o gerenciamento de etapas e a confirmação de remoção da negociação.

## 2.12.1-br.60

- Refina o Pipeline com cabeçalho e filtros compactos, totais junto às etapas e cartões que destacam cliente, valor e próxima ação.
- Resume etapa e valor no painel da negociação e destaca prazo e responsável pela próxima ação.

## 2.12.1-br.59

- Permite excluir tarefas pela lista ou pelo editor, com confirmação e acesso restrito ao criador ou responsável com permissão de operação.

## 2.12.1-br.58

Atualização acumulada a partir da 2.12.1-br.47 em produção.

- Amplia os relatórios de Resultados e adiciona automação por funil, permissões para API e MCP, e notificações de menções internas.
- Reorganiza o compositor de conversas, a Agenda, a Área de clientes, o login e telas de Configurações.
- Adiciona seleção em lote na Caixa de e-mail.

- Mostra o indicador nativo de gravação enquanto a IA prepara uma nota de voz no WhatsApp conectado via Uazapi.
- Ajusta a largura dos filtros de Resultados em telas pequenas.

## 2.12.1-br.57

- Amplia Resultados com indicadores de Pipeline, Prospecção, Propostas, Atendimento, Campanhas, Financeiro, Agenda e Tarefas, com filtros por período, comparação e links para os registros.
- Alinha o editor de notas internas ao de respostas e mantém o aviso de visibilidade para a equipe.

## 2.12.1-br.56

- Adiciona modos Manual, Sugestões e Automático por funil, com critérios de qualificação por etapa.
- Exibe sugestões da IA nas negociações para aplicar ou dispensar e permite avançar após o aceite de uma proposta.

## 2.12.1-br.55

- Centraliza API, MCP, webhooks e atividade em Integrações, com permissões por módulo e validade das chaves.
- Adiciona tarefas, prospecção e propostas às integrações, além de webhooks assinados de criação de contato, mudança de etapa e aceite de proposta.
- Adiciona orientações de atendimento, prospecção, vendas e integrações ao perfil da Nea, com consulta opcional ao catálogo de Propostas.
- Reorganiza o compositor com abas, campo de mensagem e barra de ações, e exibe as marcas dos canais nos avatares da Caixa de entrada.

## 2.12.1-br.54

- Adiciona menções à equipe em notas internas da Caixa de entrada, Pipeline e Caixa de e-mail, e em comentários internos de Prospecção e Propostas.
- Centraliza as notificações de menções no Meu dia e nos avisos do CRM, com acesso direto à nota e respeito às permissões de cada registro.

## 2.12.1-br.53

- Redesenha o login com uma apresentação dos módulos, formulário em destaque e controle de visibilidade da senha.
- Exibe os compromissos do mês abaixo do calendário, seguindo as visualizações de dia e semana.

## 2.12.1-br.52

- Permite definir um funil principal por organização. Novos contatos que entram no pipeline sem etapa indicada começam na primeira etapa aberta desse funil.
- Atualiza o visual das configurações de Aparência, Modelos, Respostas rápidas e Equipe.

## 2.12.1-br.51

- Alinha a lista de compromissos da Agenda ao período selecionado, organiza o ano por mês e corrige o contorno de seleção do domingo na semana.

## 2.12.1-br.50

- Redesenha as configurações de Marca do CRM e Funis e conversões com seções responsivas, prévia da identidade e painéis por plataforma de anúncios.

## 2.12.1-br.49

- Move o botão Área de clientes para Ações da conversa no painel de detalhes, quando a integração está ativa.

## 2.12.1-br.48

- Adiciona seleção de conversas na Entrada de e-mails, com envio à lixeira das selecionadas, da página inteira ou de todos os resultados da conta e busca.

## 2.12.1-br.47

- Adiciona a lixeira recuperável da Caixa de e-mail no CRM.
- Exibe os e-mails em HTML com imagens incorporadas, opção para carregar imagens externas e visualização em texto.
- Ordena as conversas e suas mensagens da mais recente para a mais antiga.
- A primeira sincronização após a atualização revisita o histórico configurado da conta para recuperar as versões HTML disponíveis no servidor IMAP.

## 2.12.1-br.46

- Organiza a Área de clientes em guias individuais de Serviços, Faturas, Chamados e Cadastro com o layout do editor de contatos.

## 2.12.1-br.45

- Atualiza componentes de autenticação, Next.js e a cadeia de testes com correções de segurança. O desenvolvimento local com pnpm requer Node.js 22.13 ou superior.
- Protege o login contra incorporação em outros sites, ativa HSTS e usa o IP informado pelo proxy confiável no limite de requisições.
- O receptor de releases do Dokploy verifica um backup antes de trocar a imagem e pode reinstalar a versão anterior se a implantação falhar. Atualize o receptor no servidor antes da publicação. O backup do banco fica disponível para restauração manual.

## 2.12.1-br.44

- Adota a nova ordem padrão do menu, com separadores antes de Financeiro e Guia de início. A personalização de cada usuário é mantida.

## 2.12.1-br.43

- Atualiza os pop-ups de escrita e resposta de e-mail com cabeçalho padrão, campos opcionais recolhíveis e ações fixas no rodapé.

## 2.12.1-br.42

- Corrige o salvamento do menu personalizado com a Caixa de e-mail e padroniza os controles do organizador.

## 2.12.1-br.41

- Corrige a rolagem vertical da lista e da leitura de e-mails em conversas longas.

## 2.12.1-br.40

- Permite definir acesso individual ou compartilhado às conexões de WhatsApp, Instagram, Messenger, TikTok e Zernio em Configurações → Equipe → Acesso às conexões.
- Aplica a regra na Caixa de entrada, contatos, conversas vinculadas e envios por conta. As caixas de e-mail do CRM têm acesso por membro nas configurações do módulo.

## 2.12.1-br.39

- Corrige a altura do cabeçalho da Caixa de e-mail em telas altas.

## 2.12.1-br.38

- Caixa de e-mail opcional com contas IMAP/SMTP, permissões por conta, caixa de entrada, busca, respostas, anexos, rascunhos, agendamento e notas internas.
- Vínculos de e-mails com Contatos, Pipeline, Tarefas, Agenda, WhatsApp e Prospecção.
- Ative o módulo em Configurações → Módulos e conecte as contas de atendimento e comercial.

## 2.12.1-br.37

- Completa dados cadastrais por CNPJ e endereço por CEP na ficha de Contatos e no link público de cadastro.
- Preserva dados preenchidos manualmente e usa a razão social registrada em novas propostas e novas fichas de faturamento.
- Redesenha o formulário público com a marca da empresa, layout responsivo e opções adicionais recolhidas.

## 2.12.1-br.36

- Adiciona voz da IA no WhatsApp, com ElevenLabs, seleção de modelo e voz e prévia em Configurações → IA.
- Permite escolher resposta por voz após áudio ou em todas as respostas, com apresentação personalizada e opção de enviar os detalhes por escrito.
- Permite gerar áudio a partir de abordagens da Prospecção e anexar notas de voz a campanhas Uazapi.

## 2.12.1-br.35

- Adiciona Configurações → E-mails do CRM, com SMTP protegido por TLS, teste de envio e prévia dos modelos com a marca do painel.
- Envia boas-vindas para contas criadas manualmente e permite convidar pessoas da equipe por e-mail para que definam a senha.
- Oferece redefinição na tela de login depois de ativar o SMTP, com links de uma hora e uso único.

## 2.12.1-br.34

- Adiciona Configurações → Equipe → Permissões, com perfis por pessoa, grupos, triagem e níveis de acesso por módulo.
- Permite marcar conversas como confidenciais e compartilhar o acesso com pessoas específicas. Caixa de entrada, busca, vínculos de tarefas, Agenda e Meu dia consultam as regras de visibilidade no servidor.
- A migração preserva os acessos atuais até a aplicação de um perfil ou a criação de uma conversa confidencial. Superfícies que ainda consultam registros agregados ficam indisponíveis para usuários sujeitos ao escopo por conversa.

## 2.12.1-br.33

- Permite escolher o lembrete no formulário de nova tarefa e informa quando é necessário definir um prazo.

## 2.12.1-br.32

- Abre a ação Adicionar à campanha no painel da ficha da empresa, seguindo o padrão das demais ações de Prospecção.
- Reorganiza a ficha da empresa com canais de contato em destaque, cadastro agrupado e acompanhamento comercial ao lado.

## 2.12.1-br.31

- Sugere o mapeamento do cadastro e dos campos extras a partir de um exemplo do formulário. Permite editar integrações ativas e preenche a ficha do contato a cada envio.
- Vincula envios aos contatos existentes quando telefone ou e-mail permitem identificar o cadastro. Registra envios ambíguos para revisão.
- Aumenta a largura da Agenda da conversa em telas com espaço para manter os nomes das opções em uma linha.

## 2.12.1-br.30

- Mantém a rolagem dentro dos pop-ups da conversa e estabiliza o tamanho dos cards ao alternar as opções de agendamento.

## 2.12.1-br.29

- Move o link para o cliente escolher o horário para a janela Agenda da conversa, junto do Google Meet.
- Padroniza os pop-ups de Agenda, Mensagem interativa e Cobranças com o cabeçalho da Próxima ação.

## 2.12.1-br.28

- Exibe os atalhos de mensagem interativa, agenda e cobrança diretamente na barra de resposta do simulador local.

## 2.12.1-br.27

- Permite adicionar, mover e remover separadores em Organizar meu menu, mantendo as preferências já salvas e a opção de restaurar o padrão.
- Destaca Abrir fatura e Ver oferta como botões de ação no Financeiro.

## 2.12.1-br.26

- Reorganiza o Financeiro com cartões de cobranças, indicadores por situação e navegação visual entre cobranças e assinaturas.
- Atualiza o diretório de contatos com filtros agrupados, registro mais legível, ações alinhadas e paginação junto à lista.
- Ajusta o espaço dos filtros de tarefas em telas pequenas.

## 2.12.1-br.25

- Reorganiza a lista de tarefas com grupos por data, cartões de atividade e destaque para prazo e situação.
- Atualiza os detalhes da tarefa com ações no cabeçalho, resumo de responsáveis e prazos, e seções próprias para subtarefas, comentários, listas, vínculos e anexos.

## 2.12.1-br.24

- Reorganiza o painel de negociação do Pipeline nas seções Atendimento, Comercial e Ficha e Notas. Destaca o funil e a etapa atual e agrupa as ações de acompanhamento e faturamento.
- Exibe a próxima ação e a transferência de funil em cartões expansíveis e apresenta o histórico com ícones por tipo de registro.

## 2.12.1-br.23

- Corrige textos residuais em espanhol e traduz nomes de etapas legadas e os respectivos rótulos do histórico do pipeline.
- Redesenha a listagem de propostas, o editor e os detalhes para destacar cliente, validade, vencimento e valor.
- Organiza campanhas em cartões pesquisáveis, com público, envios e respostas. A prévia da primeira mensagem fica no resumo do editor.
- Reorganiza o Meu dia em um painel de indicadores, uma linha do tempo e uma coluna de atendimento e tarefas nas três visões de período.

## 2.12.1-br.22

- Aplica o acabamento visual da Agenda aos cabeçalhos e painéis das principais áreas do CRM, incluindo atendimento, vendas, tarefas, financeiro, configurações e páginas de entrada.

## 2.12.1-br.21

- Atualiza a Agenda nas visões Dia, Semana, Mês e Ano, com filtros por tipo, contagem por data e detalhes dos compromissos.
- Padroniza o calendário de reuniões, a lista de agendamentos e a janela de bloqueio de horários.
- Remove a legenda WhatsApp · Uazapi abaixo do campo de resposta.

## 2.12.1-br.20

- Exibe telefones brasileiros com DDD entre parênteses e mantém o nome da conexão no cabeçalho da conversa.
- Atribui uma conversa sem responsável à pessoa que enviar uma resposta pela caixa de entrada.
- Mantém Informações do atendimento na aba da ficha em Editar contato.

## 2.12.1-br.19

- Melhora a leitura dos campos do contato e coloca Informações do atendimento como primeira opção de Ações da conversa.
- Alinha foto, nome e identificação do canal na conversa. O responsável passa a ser gerenciado em Acompanhamento do cliente.
- Adiadas entra na faixa de filtros da Caixa de entrada, com rolagem lateral e acesso direto às conversas adiadas.

## 2.12.1-br.18

- A antiga ficha passa a se chamar Informações do atendimento e pode ser consultada e editada em Acompanhamento do cliente e na aba dedicada de Editar contato.

## 2.12.1-br.17

- Reorganiza o seletor de pausa da IA nos detalhes da conversa e renomeia o atalho para Valor da negociação.

## 2.12.1-br.16

- Deixa Editar contato visível junto à ação de cadastro em Acompanhamento do cliente.

## 2.12.1-br.15

- Compacta Detalhes da conversa. O cadastro se expande no próprio painel, a ficha fica em Informações do contato e o funil e as observações abrem sob demanda.
- Padroniza o ícone de Propostas e a tipografia da solicitação de cadastro com o tema. Na troca de funil, o seletor lista as etapas abertas que podem receber a negociação.

## 2.12.1-br.14

- Move a solicitação de cadastro para Ações da conversa, em Acompanhamento do cliente. Quando o cliente preenche o cadastro, a mesma ação dá acesso aos dados enviados.
- Exibe Área de clientes no cartão do contato quando a integração está ativa.

## 2.12.1-br.13

- Padroniza o botão de fechar o pop-up de cobranças na conversa com o ícone de Próxima ação.

## 2.12.1-br.12

- Reúne as ações nos Detalhes da conversa em Acompanhamento do cliente, com os grupos Retornos e agenda e Negociação.

## 2.12.1-br.11

- Atualiza o pop-up de Próxima ação com o nome do contato, formulário responsivo e lembrete destacado.

## 2.12.1-br.10

- Padroniza os botões dos detalhes da conversa e explicita a edição do contato, o estado do atendimento, o funcionamento do adiamento e o link de agendamento.

## 2.12.1-br.9

- Restaura o painel contínuo de Detalhes da conversa e reúne propostas, próxima ação e cobranças no mesmo cartão. Atendimento, Pipeline, agenda e ficha voltam a aparecer na ordem usada em produção.
- Preserva o popup da Área de clientes, a edição do cadastro e o feedback ao salvar observações.

## 2.12.1-br.8

- O GitHub Actions implanta a imagem de cada release no Dokploy depois que as verificações do mesmo commit passam na `main`. O workflow confirma a versão em produção pelo endpoint de saúde do CRM.

## 2.12.1-br.7

### Implementações

- A Área de clientes abre um popup responsivo com serviços, faturas em aberto, chamados e cadastro. A solicitação de dados e o preenchimento pelo portal ficam na coluna Cadastro.
- Os painéis da Caixa de Entrada e do Pipeline têm seções por abas. O Pipeline ganha busca, filtros de responsável e prioridade, além de destaque para ações atrasadas.
- A Agenda abre o bloqueio de horário na data selecionada. O botão Adiadas da Caixa de Entrada abre uma lista que inclui retornos futuros.
- Cabeçalhos padronizados, ação de conversa contextual nos Contatos, menu de ações compacto no chat e acesso direto à Uazapi nas Configurações quando habilitada.

### Correções

- O filtro Hoje do Meu Dia respeita o período. Conversas adiadas para outras datas ficam acessíveis pela lista Adiadas.
- Os painéis exibem um aviso quando o salvamento das observações falha e permitem tentar novamente.

### Atualização

- Ao atualizar da versão 2.12.1-br.6, reutilize as variáveis de ambiente, o banco e os volumes existentes. Use o Nea 2.0.2-br.7.

## 2.12.1-br.6

- O agente Nea reaproveita a transcrição de áudios recebidos e usa o provedor de áudio do CRM quando precisa transcrever.
- Corrige chamadas com ferramentas do GPT-6 Luna na OpenAI e limita a digitação na Uazapi, encerrando o indicador no repasse à equipe.
- Para atualizar a partir de 2.12.1-br.5, atualize o CRM e o Nea (2.0.2-br.7) juntos, reaproveitando o banco e os volumes da instalação.

## 2.12.1-br.5

- Corrige o teste da conexão com a API oficial da OpenAI e informa separadamente falhas de modelo e de cota.
- Permite escolher OpenAI ou OpenRouter e configurar uma chave e um modelo para cada etapa de áudio.
- Para atualizar a partir de 2.12.1-br.4, mantenha o banco e os volumes existentes. A migração preserva a OpenRouter nas configurações de áudio existentes.

## 2.12.1-br.4

- Contatos ganham ficha de pessoa ou empresa, edição do telefone, canais digitais, endereço e pessoas de referência.
- O módulo Propostas reúne catálogo de produtos, itens avulsos, página de aceite e PDF. A proposta aceita gera uma cobrança no Asaas vinculada ao atendimento e à agenda.
- Para atualizar a partir de 2.12.1-br.3, reutilize o banco e os volumes existentes. As migrações são aplicadas na inicialização. Ative Propostas em Configurações → Módulos quando quiser disponibilizar o recurso à equipe.

## 2.12.1-br.3

- Modelos de botões e carrosséis compartilhados pela equipe no editor de mensagens da Uazapi.

## 2.12.1-br.2

A identidade WordPane aparece na instalação, no primeiro acesso, na interface e nos ícones. As cobranças Asaas enviadas pela Uazapi levam um botão para abrir a fatura. O projeto inclui um ambiente de teste local e publicação de imagens versionadas a partir do GitHub.

Para atualizar a partir de 2.12.1-br.1, reutilize o banco, o volume de mídia e as variáveis da instalação. Consulte o [guia de atualização](INSTALL-IA.md#verificação-e-atualização).

## 2.12.1-br.1

Primeira edição brasileira com atendimento pela Uazapi, conversas adicionais pelo Zernio e cobranças Asaas vinculadas às ofertas do pipeline.

## Histórico da base Vocero CRM

## 2.12.1 — 2026-11-29

Ajustes → API ya no muestra «Application error» en las instancias con
`API_V1=on`. Pasaba también con la imagen oficial: al compilar en Linux,
Next 15.5.28 dejaba el componente de las llaves fuera de la página. Actualizar
es redesplegar con la etiqueta `2.12.1`: sin migración ni variables nuevas.

## 2.12.0 — 2026-11-24

El agente contesta una vez por ráfaga y el cliente ve «escribiendo…» desde
el inicio, y el buscador de la Bandeja encuentra también lo que se dijo en
los mensajes. Actualizar es redesplegar con la etiqueta `2.12.0`: sin
migración. La única variable nueva, `AGENT_COALESCE_LARGO_MS`, es opcional
(8 s por defecto). Recomendado: bajar `AGENT_COALESCE_MS` a 3–4 s. Nea no
tiene que cambiar.

### Nuevo

- **La espera de la ráfaga se adapta al mensaje** (spec 078). Antes de
  mandarle el turno al agente, el CRM espera a que el cliente termine de
  escribir. Ahora la espera la decide el último mensaje: tras un saludo, un
  «ok», el texto de un anuncio, tres palabras o menos, una foto o un sticker
  espera más (`AGENT_COALESCE_LARGO_MS`, 8 s por defecto), porque casi siempre
  viene otro mensaje detrás; tras una pregunta o una frase completa, la
  espera de siempre (`AGENT_COALESCE_MS`). Así el agente contesta una vez y
  no dos. Con esto conviene bajar `AGENT_COALESCE_MS` a 3–4 s para que las
  preguntas completas se contesten antes (el valor por defecto no cambia).
- **«Escribiendo…» desde el inicio.** El cliente ve «escribiendo…» en cuanto
  su mensaje llega a la cola del agente, no hasta que el agente empieza a
  pensar: la espera ya no parece silencio. Solo en WhatsApp.
- **Buscar dentro de los mensajes, como en WhatsApp** (spec 079). Desde 3
  letras, el buscador de la Bandeja enseña debajo de «Chats» una sección
  «Mensajes» con los que contienen lo buscado (texto o pie de foto, sin
  importar acentos ni mayúsculas, los 30 más recientes) y la coincidencia
  resaltada. Tocar uno abre la conversación centrada en ese mensaje. Sin
  migración.

## 2.11.0 — 2026-11-24

La IA vuelve sola cuando el equipo deja de atender, y nadie se queda
esperando a una persona sin que el equipo lo vea. Actualizar es redesplegar
con la etiqueta `2.11.0`: la migración `0032_la_ia_vuelve_sola` se aplica
sola al arrancar. Sin variables nuevas. En una instalación que actualiza,
«Cuándo vuelve la IA» queda en «nunca» hasta que lo cambies en la pantalla
Agente. Nea no tiene que cambiar: la nota `humanAttention` es opcional.

### Nuevo

- **La IA vuelve sola** (spec 076). Cuando una persona contesta o el agente
  pasa la conversación a una persona, la IA ya no queda en pausa para
  siempre: si el cliente vuelve a escribir y el equipo lleva N horas sin
  escribirle, la IA retoma y el hilo dice «La IA volvió a atender (24 h sin
  respuesta del equipo)». N se fija en la pantalla Agente («Cuándo vuelve la
  IA»), en la API v1 y en el MCP (`reactivateAfterHours`, de 1 a 720; vacío =
  nunca). Un negocio nuevo nace con 24 h; una instalación que actualiza queda
  en «nunca» hasta que lo cambies. Nunca vuelve tras hostilidad, con el agente
  apagado ni en el Laboratorio.
- **Pausa con duración.** Al apagar la IA en el panel de la conversación
  eliges 1 hora, hasta mañana (9:00 en la zona del negocio) o indefinida; al
  vencer, la IA vuelve cuando el cliente escribe.
- **El cerebro sabe que hubo una persona.** Al volver, el despacho trae
  `humanAttention` con lo que el equipo y el cliente se dijeron mientras la IA
  estaba en pausa, y anuncia `atencion_humana` en `capabilities`. Es opcional:
  un cerebro que no lo lee funciona igual. **Migración
  `0032_la_ia_vuelve_sola`** (se aplica sola al arrancar).
- **Esperando a una persona** (spec 077). Nueva pestaña «Esperando» en la
  Bandeja con los clientes que esperan a una persona (traspaso o IA en pausa,
  su último mensaje sin respuesta y la ventana abierta), de quien más lleva a
  quien menos, con «Espera · 12 min» en gris, ámbar (5 min) o rojo (15 min).
  Arriba de cualquier pantalla, un cintillo dice cuántos esperan, y a los 15
  minutos sale un aviso con sonido, una vez por espera. Cada persona elige en
  Ajustes → Apariencia si ve el cintillo y el aviso, solo el aviso o nada, y
  si suena. La API v1 trae `espera` en cada conversación y acepta
  `?filter=esperando`; el MCP, `list_conversations` con `esperando: true`.
  Sin migración.

## 2.10.0 — 2026-11-24

Las reacciones a los mensajes, todo lo que llega por Instagram, Messenger y
TikTok, una sola respuesta del agente por ráfaga y una sesión que ya no se
cae a la semana. Actualizar es redesplegar con la etiqueta `2.10.0`: las
migraciones `0029_reacciones`, `0030_que_no_se_pierda_nada` y
`0031_una_respuesta` se aplican solas al arrancar. La única variable nueva,
`RED_DE_SEGURIDAD_MS`, es opcional. Nea no tiene que cambiar: un cerebro que
no manda `dispatchId` funciona igual que antes.

### Nuevo

- **Reacciones a los mensajes** (spec 072). Las reacciones del cliente ya no
  se descartan: se ven debajo de la burbuja, agrupadas por emoji, dicen quién
  reaccionó y se actualizan en vivo. El equipo reacciona desde la Bandeja (la
  carita junto a ↩ con el ratón, o el menú de mantener presionado en el
  teléfono) y el cliente la ve en su app; otro emoji la reemplaza y tocar la
  propia la quita. Funciona en WhatsApp y en Instagram y Messenger por
  Zernio; con app propia de Meta y en TikTok no se puede reaccionar.
  **Migración `0029_reacciones`** (se aplica sola al arrancar).
- **Que no se pierda nada** (spec 074). Las fotos, videos, audios y archivos
  de **Instagram, Messenger y TikTok** entran todos (antes, solo el texto o el
  primer adjunto), por Meta directo y por Zernio, y se copian a `MEDIA_DIR` al
  llegar: la URL que mandan caduca en horas. Un grupo de fotos despierta al
  cerebro una sola vez, con todo en la ráfaga; el cerebro las baja por
  `/api/bot/media/{mediaId}` con el id interno (`ma_…`). Tope por adjunto:
  foto 10 MB, sticker 2 MB, lo demás 25 MB. Solo se bajan de un host de Meta
  (Meta directo) o de un host público (Zernio), nunca de la red interna.
- **Mensajes editados** en WhatsApp (coexistencia): la burbuja dice «Editado»
  y «Ver el original» enseña lo que decía la primera vez. Llega en vivo y no
  despierta al cerebro. **Migración `0030_que_no_se_pierda_nada`** (se aplica
  sola al arrancar).
- **Lo que la bandeja no sabe mostrar ya no se descarta** (tarjetas,
  encuestas, pedidos, lo que la plataforma no entrega): queda como «Este
  mensaje no se puede mostrar aquí. Revísalo desde el teléfono», sin guardar
  su contenido, con un botón «Pedírselo en texto» que escribe la pregunta en
  la caja sin enviarla.
- **Una sola respuesta por ráfaga** (spec 075). Si el cliente vuelve a
  escribir mientras el agente piensa, el agente contesta una sola vez, con
  todo lo que el cliente dijo, en vez de mandar dos respuestas que se pisan.
  El despacho anuncia `dispatch_superado` en `capabilities`, y un cerebro que
  manda `dispatchId` y `dropIfSuperseded: true` en `POST /api/bot/messages`
  recibe `409 dispatch_superado` cuando su turno ya quedó atrás. Es opcional:
  un cerebro que no manda esos campos se comporta igual que antes.
- **Nadie se queda sin respuesta** (spec 075). Una red de seguridad revisa
  cada minuto los turnos que el cerebro recibió y nunca contestó: a los 10
  minutos se los vuelve a mandar (con `relaunch: 1`, luego `2`) y, si siguen
  sin respuesta, pasa la conversación a una persona con el motivo «El agente
  no logró contestar», visible en la Bandeja y en el hilo. No relanza un
  «gracias» o un 👍, ni con la IA en pausa, el agente apagado, fuera de la
  ventana del canal o en el Laboratorio. **Migración `0031_una_respuesta`**
  (se aplica sola al arrancar; lo entregado antes de actualizar no se
  relanza). Variable opcional `RED_DE_SEGURIDAD_MS` (60000; `0` la apaga).

### Arreglado

- **La sesión ya no se cae a los 7 días aunque entres a diario** (spec 073).
  El servidor alargaba la sesión en la base sin poder entregar la cookie
  nueva, así que el navegador se quedaba con la caducidad del login y te
  sacaba a la semana. Ahora el servidor la lee sin alargarla y la renueva el
  navegador, con base y cookie juntas: al abrir la app, al volver a la
  pestaña y cada hora. Sin migración ni variables nuevas.

## 2.9.0 — 2026-11-23

Cada persona fija sus chats importantes arriba de la Bandeja, y la simulación
ya no pierde los traspasos lentos del cerebro. Actualizar es redesplegar con
la etiqueta `2.9.0`: la migración `0028_fijar_chats` se aplica sola al
arrancar. No hay variables nuevas y Nea no cambia.

### Nuevo

- **Fijar chats arriba de la Bandeja** (spec 070). Cada persona del equipo fija
  hasta 3 conversaciones, que quedan arriba en cualquier pestaña y filtro, como
  en WhatsApp. En escritorio, con la chincheta que aparece al pasar el mouse
  por la fila; en el celular, desde la cabecera del chat abierto. Lo que fija
  una persona no cambia la Bandeja de las demás. **Migración
  `0028_fijar_chats`** (se aplica sola al arrancar).

### Arreglado

- **La simulación del MCP y el Laboratorio esperan a que el cerebro termine
  su turno** (spec 071). Cerraban el turno 1.5 s después de la primera
  respuesta, o en el acto si el cerebro traspasaba primero: un traspaso lento
  se contaba en el turno siguiente y una despedida después del traspaso se
  perdía. Ahora el turno se cierra tras 4 s sin novedades (cada mensaje,
  traspaso, cambio de etapa o cita reinicia la espera), con tope de 20 s.

## 2.8.0 — 2026-11-23

La IA ya no habla encima de una persona, y Vocero se puede configurar desde
Claude. Actualizar es redesplegar con la etiqueta `2.8.0`: la migración
`0027_api_v1_mcp` se aplica sola al arrancar. La API v1 y el MCP quedan
apagados hasta poner `API_V1=on`; sin esa variable todo queda como en la 2.7.
Nea no cambia.

### Nuevo

- **API pública v1, MCP y conexión con Claude** (spec 069), detrás de
  `API_V1=on` (apagada, toda la superficie responde 404). El dueño crea llaves
  en Ajustes → API y MCP para n8n o scripts, o conecta Claude (claude.ai,
  Claude Code) por OAuth para configurar y probar su agente desde la
  conversación: `simulate_conversation` lo prueba sin WhatsApp con el cerebro
  conectado. Guía en [docs/api-v1.md](docs/api-v1.md). **Migración
  `0027_api_v1_mcp`** (se aplica sola al arrancar).

### Arreglado

- **La IA ya no habla encima de una persona** (spec 068). Contestar desde la
  Bandeja (texto, adjunto, reenvío o plantilla) pausa la IA de esa
  conversación igual que contestar desde el teléfono: antes, si el cliente
  volvía a escribir, el cerebro le contestaba encima. Se devuelve con
  «Reactivar» en el panel. El motivo ahora dice «Respondió una persona del
  equipo».
- **Una respuesta citando ya no se pierde por el `131009` de Meta**: se
  reintenta una vez como texto simple y el hilo la guarda sin la cita.
- **El panel del contacto ya no arrastra datos del chat anterior** al cambiar
  de conversación (antes, guardar en ese instante podía escribir las notas de
  un contacto en otro).

## 2.7.0 — 2026-10-29

Conectar el número con la ventana oficial de Meta. Actualizar es redesplegar con
la etiqueta `2.7.0`: no hay migraciones. Las variables nuevas son opcionales y,
sin ellas, todo queda como en la 2.6. Nea no cambia.

### Nuevo

- **«Conectar con Meta» en Ajustes → WhatsApp** (#187, spec 066). Abre el
  Embedded Signup v4 de Meta (Facebook Login for Business) y deja el número
  conectado sin pegar credenciales: canjea el `code`, comprueba que el número
  sea de la WABA, lo registra si hace falta (PIN del dueño o uno generado que
  se muestra una sola vez), guarda las credenciales cifradas y registra el
  webhook en la Cuenta de WhatsApp y en la Cuenta de mensajes. Solo para
  `owner`/`admin`. Sin coexistencia por ahora: si Meta la ofrece, se avisa y no
  se guarda nada. Guía del panel en [`docs/embedded-signup.md`](docs/embedded-signup.md).
- **Variables** `META_APP_ID` y `META_EMBEDDED_CONFIG_ID`, más `META_APP_SECRET`
  de la misma app. Si falta cualquiera, el botón no aparece y queda el
  formulario manual.

### Arreglado

- **El `#100/2388339` al suscribir la app en la Cuenta de WhatsApp ya no es
  error** si la Cuenta de mensajes respondió bien (#187). Meta dejó de aceptar
  `subscribed_apps` en la Cuenta de WhatsApp después del split; en la 2.6
  guardar la conexión mostraba un aviso rojo aunque el webhook funcionara.

## 2.6.1 — 2026-10-29

Mantenimiento. Actualizar es redesplegar con la etiqueta `2.6.1`: no hay
migraciones ni variables nuevas. Nea no cambia.

### Seguridad

- **zod 4 en la app** (#184). El zod 3 caía en GHSA-mrhx-c7xc-m3w5 (agotar
  la memoria al validar colecciones grandes) y la rama 3.x no tiene parche. Era
  el pendiente de la 2.5.3. Los mensajes de error por defecto de una petición
  inválida (el `message` del 422) cambian de redacción.

### Arreglado

- **El build ya no depende de Google Fonts** (#183). Las seis familias viven
  en el repo (`src/app/fonts`, licencia OFL) con `next/font/local`; antes un
  hipo de la red de Google tumbaba el build. Quien construye desde el código
  ya no necesita salida a internet para las fuentes.

## 2.6.0 — 2026-10-29

Plantillas que funcionan con el split de Meta de 2026, y las que creaste fuera
de Vocero ya aparecen. Actualizar es redesplegar con la etiqueta `2.6.0`: la
migración `0026` se aplica sola al arrancar y no hay variables nuevas. Nea no
cambia. Sin más pasos, la instancia sigue igual que en la 2.5; para usar la
Cuenta de mensajes, sigue
[migrar.md](specs/065-cuenta-de-mensajes/migrar.md).

### Nuevo

- **La Cuenta de mensajes** (065). Desde 2026 Meta separa la cuenta de
  WhatsApp (el número) de la Cuenta de mensajes (plantillas y pago).
  - Ajustes → WhatsApp tiene un campo opcional para su ID. Si lo dejas vacío,
    Vocero intenta encontrarla.
  - Las plantillas se crean y se sincronizan ahí, y el webhook se registra en
    las dos cuentas. Sin él, en las cuentas ya separadas los mensajes
    entrantes podían no llegar.
  - El aviso de estado de una plantilla llega por cualquiera de las dos.
  - Al desconectar, se quita también de la Cuenta de mensajes.
- **Sincronizar importa las plantillas creadas fuera de Vocero** (065):
  `hello_world` y las del Administrador de WhatsApp. Solo las que Vocero sabe
  enviar: cuerpo con variables, encabezado de texto fijo, pie y botones sin
  variables. Las de encabezado con imagen, URL dinámica o autenticación se
  quedan fuera. Recorre todas las páginas, no solo la primera.

### Arreglado

- **Crear una plantilla ya no falla con «Invalid parameter»** en una cuenta
  partida (Meta responde `#100`/`2388339` en la cuenta de WhatsApp). Si aún
  no guardaste la Cuenta de mensajes, el error dice dónde agregarla.

## 2.5.3 — 2026-10-28

Una versión de seguridad: **actualiza cuanto antes**. Actualizar es
redesplegar con la etiqueta `2.5.3`: no hay migraciones ni variables nuevas.
Nea no cambia. Si construyes desde el código, reconstruye la imagen (la base
de Node también cambia).

### Seguridad

- **Next.js 15.5.28 y sharp 0.35.5** (#171). Cierran un RCE sin autenticación
  en el optimizador de imágenes con SVG (CVE-2026-96889 /
  GHSA-2464-fhr4-w9xw) y un DoS en Server Actions (GHSA-p3m5-59mp-jv5r).
- **Node 22.23.4** como imagen base, fijada en las tres etapas del
  `Dockerfile`. Cierra el fallo del decodificador Brotli (CVE-2026-111497) y
  el resto de la tanda del 21-oct.
- **drizzle-orm 0.45.4** (y drizzle-kit 0.31.11). Cierra la inyección SQL en
  identificadores (CVE-2026-39356); el código de Vocero no la exponía.
- **zod 4.6.7** dentro de better-auth (GHSA-mrhx-c7xc-m3w5). El zod 3 de la
  app no tiene parche: sus arrays van detrás de sesión o de `BOT_API_KEY`, y
  migrar a zod 4 irá aparte.

Gracias a Denys (@revudev) por el PR.

## 2.5.2 — 2026-10-27

Una Bandeja rápida con muchos mensajes. Actualizar es redesplegar con la
etiqueta `2.5.2`: no hay migraciones ni variables nuevas. Nea no cambia.

### Arreglado

- **La lista de conversaciones ya no se arrastra** (064). Con decenas de
  miles de mensajes, la Bandeja tardaba segundos y saturaba Postgres.
  - La vista previa del último mensaje usa el índice: de ~750 ms a ~2 ms con
    40 000 mensajes y 300 conversaciones.
  - Una ráfaga de mensajes recarga la lista una vez, no cuatro por mensaje:
    10 mensajes seguidos pasan de 40 peticiones a 2–3. La Bandeja, el
    contador del menú y Ctrl+K comparten la misma lista.

## 2.5.1 — 2026-10-25

Un retoque de interfaz. Actualizar es redesplegar con la etiqueta `2.5.1`: no
hay migraciones ni variables nuevas. Nea no cambia.

### Nuevo

- **Fondo del chat con dibujos** (063), al estilo de WhatsApp pero propios:
  40 dibujos en línea, en un mosaico que se repite sin costuras.
  - Van en todos los temas, también en el propio, con un tono suave para el
    modo claro y otro para el oscuro. Alto contraste va sin dibujos.
  - Los dibujos son el fondo de la tarjeta del chat: se quedan quietos al
    desplazar los mensajes y el compositor no los tapa. La pantalla de
    «Elige una conversación» también los lleva.

### Arreglado

- El brillo de fondo de la pantalla vacía de la Bandeja ya se ve en la
  computadora.

## 2.5.0 — 2026-10-24

Un Vocero nuevo por fuera, y a gusto de cada quien. Actualizar es
redesplegar con la etiqueta `2.5.0`: no hay migraciones ni variables nuevas.
Nea no cambia.

### Nuevo

- **Diseño de tarjetas** (061): la app son tarjetas separadas, muy redondas,
  sobre un fondo suave.
  - En la computadora, un **riel de iconos** reemplaza al menú lateral. La
    sección activa va rellena y la Bandeja muestra su número; abajo están la
    campana, Ajustes y tu cuenta (tema, avisos, instalar app, cerrar sesión y
    versión).
  - El buscador va en su propia cápsula.
  - El cliente escribe en **burbujas oscuras** y tus respuestas van en
    pastillas claras.
  - Escribes en una cápsula, con el **botón de enviar redondo** aparte.
  - Letra nueva: Urbanist.
- **Ajustes → Apariencia** (062):
  - **8 temas**: Menta (por defecto), Noche, Vocero, Vocero oscuro, Papel,
    Carbón, Medianoche y Alto contraste.
  - Un **tema propio** de tres colores, que avisa si algo no se lee.
  - **Letra**: Urbanist, Archivo, Inter o IBM Plex Sans.
  - **Tamaño**: chico, normal o grande.
  - **Densidad**: compacta, normal o espaciosa.
  - Todo **se guarda solo para cada persona**, y el dueño o un administrador
    puede **aplicarlo a todo el equipo**.
  - El sol y la luna saltan a la pareja del tema (Menta ⇄ Noche).
  - El acento de tu marca se queda en todos los temas.

### Cambió

- El tema claro de siempre ahora es **Menta** y el oscuro, **Noche**. El azul
  de la 2.x sigue disponible como «Vocero» y «Vocero oscuro». Quien ya usaba
  el oscuro con el botón de antes ve Noche.
- En el celular, el menú se abre igual que antes, pero ya sin la barra azul
  marino.

## 2.4.0 — 2026-10-23

Avisos aunque no estés mirando, una bandeja que no se queda callada cuando se
cae la conexión, la historia del cliente en su chat y atajos de teclado.
Actualizar es redesplegar con la etiqueta `2.4.0`: no hay migraciones ni
variables nuevas. Nea no cambia.

### Nuevo

- **Avisos del sistema** (056):
  - «Activar avisos» en el menú;
  - cuando escribe un cliente y no estás mirando Vocero, sale una
    notificación con su nombre y el mensaje, y al tocarla se abre esa
    conversación;
  - la campana los silencia igual que el sonido.

  Sin push: con Vocero cerrado no llega nada. En Windows, Chrome necesita
  tener activadas sus notificaciones en Configuración → Sistema →
  Notificaciones.
- **«Sin conexión»** (056):
  - una banda avisa «Sin internet» o «Sin conexión en tiempo real», con
    «Reintentar ahora»;
  - el tiempo real se reconecta solo (también tras un redespliegue) y la
    bandeja trae lo que llegó mientras tanto.
- **Eventos en el hilo** (054): en su lugar por hora, «Entró al embudo en
  Nuevo», «Pasó a Interesado · por Ana», «Pasó a Perdido · Le pareció caro» y
  «La IA se pausó: el cliente pidió un humano».
- **Atajos de teclado** (055):
  - **Ctrl+K** (⌘K) para ir a una pantalla o a una conversación;
  - **?** para la ayuda;
  - en la Bandeja, **Alt+J / Alt+K** para la conversación siguiente o
    anterior, **/** para el buscador, **Alt+R** para responder y **Alt+N**
    para una nota interna.
- La Bandeja abre una conversación con `/inbox?conversation=<id>`.

### Cambió

- El panel del contacto nombra también el traspaso por hostilidad.

## 2.3.0 — 2026-10-23

Reenviar cualquier mensaje y, en el celular, responder deslizando. Actualizar
es redesplegar con la etiqueta `2.3.0`: no hay migraciones ni variables
nuevas. Nea no cambia.

### Nuevo

- **Reenviar cualquier mensaje** (059), no solo imágenes:
  - el texto sale como texto;
  - imagen, video, documento y audio salen como archivo nuevo, y una nota de
    voz sigue siendo nota de voz.

  El cliente lo recibe como un mensaje nuevo: la Cloud API no permite la
  marca «Reenviado». Endpoint: `POST /api/conversations/:id/messages/forward`.
- **En el celular** (059):
  - deslizar un mensaje hacia cualquier lado lo cita;
  - mantenerlo presionado abre un menú con Responder, Reenviar y Copiar
    texto.

### Cambió

- **En la computadora**, los iconos «Responder» y «Reenviar» aparecen al pasar
  el ratón por el mensaje. Ya no está el botón «Reenviar imagen» dentro de la
  burbuja.
- **En el celular**, se quitó la flecha junto a cada burbuja, que se leía como
  «reenviar».

### Arreglado

- En la 2.3.0-rc.1, la hora de envío se salía de la burbuja en audios,
  documentos y ubicaciones.

## 2.2.0 — 2026-10-23

Lo que aprendimos de las mejores bandejas abiertas, hecho a la manera de
Vocero. Actualizar es redesplegar con la etiqueta `2.2.0`: las tres
migraciones nuevas (0023 a 0025) se aplican solas al arrancar y no hay
variables nuevas. Nea no cambia.

### Nuevo

- **Webhook a prueba de fallos** (047). Cada aviso de Meta o de Zernio se
  guarda antes de procesarlo; si algo falla, se reintenta solo (30 s, 2 min,
  10 min, 1 h y 6 h). Lo que agota los intentos se ve en Ajustes → WhatsApp,
  con un botón **Reintentar**, y `/api/health` cuenta los pendientes y los
  agotados.
- **Vocero en el celular** (048). Se instala como app desde el navegador (fila
  «Instalar app» del menú), con su icono y abriendo en la Bandeja. Necesita
  HTTPS.
- **Respuestas rápidas con «/»** (049). Al teclear `/` en el compositor sale
  un menú con las respuestas guardadas; se administran en Ajustes → Respuestas
  rápidas.
- **Notas internas** (050). El equipo deja notas en el hilo, intercaladas con
  los mensajes y en otro color. El cliente nunca las ve y llegan en tiempo
  real a quien tenga el chat abierto.
- **Borrador por conversación** (051). Lo que dejas a medio escribir sigue
  ahí al volver a ese chat, guardado en el navegador.
- **Filtros de la Bandeja** (052). Las pestañas «Todas | No leídas» y un solo
  botón **Filtrar** con la etapa, «Por vencer» (a la ventana del canal le
  quedan 2 h o menos) y «De anuncios». Cada filtro puesto se ve como etiqueta
  con ✕, y cada conversación avisa «Vence en 1 h 20 min».

### Cambió

- La etapa y «De anuncios» salieron de la barra de la Bandeja y viven en el
  menú «Filtrar» (052).

### Arreglado

- Si el archivo de un adjunto ya no está en el disco (un despliegue sin
  volumen en `/data`), el CRM lo vuelve a bajar de Meta en vez de dar 410,
  mientras Meta lo conserve. Igual, monta el volumen: es lo que guarda los
  adjuntos.

## 2.1.0 — 2026-10-22

Una bandeja que se usa como WhatsApp. Actualizar es redesplegar con la
etiqueta `2.1.0`: no hay migraciones ni variables nuevas. Va con
[Nea 2.0.2](https://github.com/kevinrivm/nea-agent/blob/main/CHANGELOG.md),
que transcribe las notas de voz pensando por el CRM sin configurar nada.

### Nuevo

- **Responder citando** un mensaje, como en WhatsApp (039).
- **Ligas clicables** en los mensajes (040).
- **Selector de emojis** en el compositor (041).
- **Pegar y reenviar imágenes** (042) y **arrastrar una imagen** al chat (043).
- **Notas de voz** (044): con la caja vacía el botón graba; se puede escuchar
  antes de mandar. Salen a WhatsApp como nota de voz (Ogg/Opus); lo que graba
  Chrome o Edge (WebM) se convierte en el servidor sin recodificar, con código
  propio.
- **Reproductor de audio** propio para todo audio del hilo (044): la onda del
  audio, tocar o arrastrar para ir a un momento y velocidad 1× · 1.5× · 2×.
- **Avisos de mensaje nuevo** (045): suena al llegar un mensaje del cliente, en
  cualquier pantalla (campana en el menú para silenciar), y la pestaña cuenta
  los chats sin leer: «(3) Vocero — CRM…».

### Cambió

- El compositor ya no ofrece enviar **ubicación ni contacto** (045). El
  servidor los sigue aceptando por la API y la bandeja sigue mostrando los que
  llegan.

### Arreglado

- Un adjunto que llegaba con la conversación abierta se quedaba en
  «descargando…» hasta recargar (044).
- Una conversación corta con una foto abría en el primer mensaje en vez del
  último (045).
- `audio/ogg; codecs=opus` (lo que graba Firefox) se rechazaba como tipo no
  reconocido al adjuntarlo (044).

## 2.0.0 — 2026-10-20

El agente sale del CRM y se conecta por contrato. Vocero se queda con lo suyo
—bandeja, pipeline, agenda, perfil del agente, conocimiento, la llave de IA y
el Laboratorio— y contesta [Nea](https://github.com/kevinrivm/nea-agent) (MIT)
u otro cerebro conectado al lado. Sin agente, Vocero es una bandeja manual.

### Actualizar desde 1.6.0

Es mayor: hay algo que hacer a mano. La guía completa, por caso (solo el
agente incluido, Nea 1.x delante, cerebro propio), es
[`docs/migrar-a-2.0.md`](docs/migrar-a-2.0.md). Lo corto:

1. Respalda la base, como siempre.
2. **docker compose**: `git pull`; si tu `.env` no tiene `BOT_API_KEY`,
   agrégala (`openssl rand -hex 32`); y `docker compose up -d`: levanta el CRM
   2.0.0 y Nea 2.0.0 sobre la misma base, con el despacho ya cableado. **Coolify**: la etiqueta `2.0.0` y un servicio más para Nea (guía,
   «El par»). Las migraciones corren solas.
3. Enciende el agente en la pantalla Agente: desde la 2.0 ese interruptor
   decide si el CRM le despacha a tu agente, y solo se enciende con el agente
   conectado y sano.
4. Si tu número recibía los webhooks en Nea 1.x, **recupera el webhook** en
   Configuración → WhatsApp.

### ⚠️ Rompe: hay que hacer algo a mano

- **El CRM ya no trae agente** (036). Quien contesta es el cerebro que
  conectas al lado: [Nea](https://github.com/kevinrivm/nea-agent) (MIT) u
  otro, por el despacho (`BRAIN_DISPATCH_URL` + `BOT_API_KEY`) y
  `/api/bot/*`. Sin cerebro, Vocero es un CRM de bandeja manual: recibe, se
  contesta a mano, pipeline y agenda. **Si usabas el agente incluido, nadie
  contesta después de actualizar** hasta que levantes Nea (`docker compose
  up -d`, o el servicio en Coolify) y vuelvas a encender el agente. El perfil, el conocimiento, la llave de Ajustes → IA y el
  Laboratorio se quedan donde estaban.
- **El interruptor de la pantalla Agente ahora decide el despacho** (036).
  Encendido = el CRM le despacha a tu agente; apagado = las conversaciones se
  quedan en la bandeja. Encenderlo exige un cerebro configurado y con su
  `/health` sano (si no, 409 `sin_cerebro`). **Si ya despachabas con la 1.6 y
  el interruptor estaba apagado** (entonces no importaba), enciéndelo después
  de actualizar; la tarjeta «Quién responde» lo avisa.

### Nuevo

- **El despacho lleva lo que el cerebro leía del webhook** (031): `adOrigen`
  en el contexto; `fileName`, `location` y `contacts` en los mensajes.
- **El Laboratorio prueba al cerebro que contesta** (033), por el despacho;
  `POST /api/bot/messages` guarda las respuestas de prueba sin enviarlas.
- **Roles como datos** (034): rol Calificador y herramientas encendidas en la
  pantalla Agente; `role` y `tools` en `/api/bot/profile`. Migración `0021`.
- **Contrato público** (035): [`docs/openapi.json`](docs/openapi.json),
  servido en `GET /api/bot/openapi.json` y validado en `pnpm test`.
- **Recuperar el webhook** (035) en Configuración → WhatsApp, para quien
  venía con Nea 1.x delante del CRM.
- **El par en el compose** (035): `docker compose up -d` levanta Nea al lado
  del CRM sobre la misma base, con el despacho ya cableado. Render trae el
  servicio `vocero-nea`; `pnpm init-env` genera `BOT_API_KEY`.
- **Tu agente piensa por el CRM** (036): `POST /api/bot/llm/{ruta}`, compatible
  con OpenAI, reenvía al proveedor de Ajustes → IA con la llave guardada. La
  llave se pone una vez, en la interfaz, y no sale del CRM; un 401 o 402 del
  proveedor la pausa en Ajustes → IA. Sin IA, 402 `sin_credencial`. `/api/bot/*`
  acepta también `Authorization: Bearer`.
- **`llm` en `/api/bot/profile`** (036): `{path, model}` con el modelo de
  Ajustes → IA, o `null` sin IA configurada. Nea 2.0 sin `LLM_API_KEY` lo usa
  solo.
- **«Conecta tu agente» en la guía de inicio** (036), opcional: se marca
  cuando el despacho está configurado y el agente contesta su `/health`. Sin
  agente, la guía dice que Vocero funciona como bandeja manual y no te deja
  atrapado en ella.
- **Tu agente mueve al lead de etapa** (038): `POST /api/bot/stage`, solo hacia
  adelante y a etapas abiertas (ganar o perder lo decide una persona), con la
  herramienta «Mover de etapa» del rol; el contexto trae `lead.nextStages`.
  Nea 2.0 la usa.
- **Adjuntos en un bucket S3-compatible** (037), opcional y apagado por
  defecto: `MEDIA_STORE=bucket` y las `MEDIA_BUCKET_*`. Lo nuevo va al bucket
  y lo viejo se sigue leyendo del volumen (sin migrar); si el bucket falla al
  escribir, el archivo queda en el volumen. `docker compose --profile bucket`
  levanta un MinIO propio. `/api/health` gana `features.media`; el sondeo de
  `mediaWritable` y `pnpm doctor` prueban el bucket. Sin SDK de AWS.

### Cambió

- **El Laboratorio necesita un agente conectado** (036): las personas le
  escriben por el despacho; sin él, crear una corrida responde 409
  `sin_cerebro` y la pantalla lo explica. El juez sigue usando la llave de
  Ajustes → IA.
- **«Quién responde»** (036) deja el agente incluido y el aviso
  `doble_respuesta`. Quedan `sin_cerebro` (informativo: bandeja manual) y
  `apagado` (agente conectado con el interruptor apagado).
- **Nea en el compose sin llave de IA** (036): el servicio `nea` ya no lleva
  `LLM_API_KEY` y `.env.example` pierde `NEA_LLM_API_KEY`. Si la tenías en tu
  `.env`, ya no se lee: puedes quitarla. Nea piensa por el CRM.
- Ajustes → IA dice para qué es la llave: con ella piensa tu agente (a través
  del CRM) y el juez del Laboratorio.

### Se fue

- El turno dentro del proceso (036): `src/server/ai/{pipeline,actions,trigger,handoff,orden-turno}.ts`,
  el prompt del agente de `prompts.ts` (quedan `renderKb` y el prompt del
  juez), `src/server/agenda/agent.ts` y `scripts/eval-silencios.ts`. Un fork
  que los tocaba tiene que llevar ese comportamiento a su cerebro.

## 1.6.0 — 2026-10-14

La versión multicanal. Instagram, Messenger y ahora TikTok llegan a la misma
bandeja que WhatsApp, se conectan pegando la llave de Zernio y se vigilan desde
una sola pantalla. El agente escribe como se debe en cada red y ya no se queda
callado ante un saludo. Y llegan dos cosas que pedían los negocios con
clientes de siempre: importar contactos y marcarlos «sin agente». Con solo
WhatsApp encendido, todo funciona como antes.

### Actualizar desde 1.5.1

1. Respalda la base, como siempre.
2. Redespliega con la imagen `1.6.0` (compose: `git pull` y
   `docker compose up -d`; Coolify: cambia la etiqueta y redespliega). Las
   migraciones `0018` a `0020` son aditivas y corren solas al arrancar.
3. Si ya tenías Instagram o Messenger por Zernio, no hay que reconectar nada.
   Al arrancar, el log dice `[boot] N secreto(s) de firma de Zernio
   cifrado(s) en reposo`: es la 030 haciendo su trabajo, una sola vez.
4. Para encender canales, pon `CHANNELS` (por ejemplo
   `whatsapp,instagram,messenger,tiktok`) y **redespliega**: un reinicio no
   carga variables nuevas. Después abre Configuración → Estado.
5. Si tienes un cerebro externo por despacho: en Instagram y Messenger, entre
   las 24 horas y los 7 días, `POST /api/bot/messages` ahora responde 409
   `window_closed` a la IA; y tras eliminar una conversación llega un evento
   `conversation.deleted` a la misma URL. Mira `type` antes de buscar
   `messages`.

TikTok está probado con el simulador y aún no con un mensaje real: la cuenta
Business de prueba sigue en revisión.

### Cambios

- **Canal de TikTok** (022), opcional y apagado por defecto: con `tiktok` en
  `CHANNELS`, los mensajes directos de tu cuenta TikTok Business entran a la
  misma bandeja, con su distintivo, y los contesta el operador o el agente.
  Llega por Zernio, con tu propia cuenta; se conecta en Ajustes → TikTok.
  Vocero aplica lo que TikTok impone y lo dice claro: ventana de 48 horas sin
  forma de reabrir, hasta 10 mensajes tras el último del cliente (el undécimo
  responde 409 `message_limit`) y texto de hasta 6,000 caracteres.
  **Aún sin probar con un mensaje real de TikTok** (solo con simulador): la
  cuenta Business de prueba está en revisión.
- **Migración `0018_canal_tiktok`**: crea la tabla `tiktok_credentials`.
  Aditiva; corre sola al arrancar y queda vacía si no usas el canal.
- **Pulido de la bandeja multicanal** (028). En Instagram, Messenger y TikTok
  el compositor ya no ofrece adjuntos, ubicación ni contacto, que esos canales
  no mandan. La bandeja vacía y el filtro de un canal sin conversaciones dicen
  qué pasa («Nadie ha escrito por Instagram todavía»). Con más de un canal, el
  menú, la pestaña y la pantalla de entrada dicen «multicanal». Y al cambiar de
  conversación ya no se arrastran el borrador ni el archivo elegido: antes un
  adjunto escogido para una persona podía salir en la conversación de otra.
  Los avatares de nombres con emoji («Kevin Belier 🐏») ya no salen rotos.
- **El agente contesta los saludos** (029). Un «Hola, prueba» —lo primero que
  escribe quien estrena su agente— se quedaba sin respuesta: el agente lo tomaba
  por un mensaje de prueba y callaba. Ahora solo calla ante un cierre («ok»,
  «gracias», un emoji). Y deja de gastar un segundo llamado al modelo en cada
  turno después del primero, así que contesta antes. Sin nada que configurar.
- **Importar contactos** (027). En Contactos, «Importar»: un CSV con una
  columna de nombre y una de teléfono (con código de país). Se lee en tu
  navegador y te enseña qué va a entrar y qué se queda fuera, con su motivo,
  antes de crear nada. No duplica ni le cambia el nombre a quien ya existía, y
  no crea conversaciones ni leads. Hasta 2,000 renglones por archivo.
- **Contactos «sin agente»** (027). Una casilla al importar, y otra en «Editar»
  de cada contacto: el agente no le responde a esa persona. Sus mensajes
  llegan a la bandeja y los atiendes tú; vale para el agente incluido y para un
  cerebro por despacho. Pensado para clientes o miembros que ya son tuyos.
- **Migración `0019_contact_ai_paused`**: una columna en `contact`, con
  valor por defecto. Aditiva; corre sola al arrancar y deja a todos tus
  contactos con agente, como estaban.
- **El secreto de firma de Zernio, cifrado** (030). Instagram, Messenger y
  TikTok guardaban en claro el secreto con el que se comprueba que un webhook
  viene de Zernio; ahora va cifrado con tu `ENCRYPTION_KEY`, como el token.
  Quien leyera un respaldo de la base podía fabricar mensajes que el CRM
  aceptaba como reales. No hay que reconectar nada.
- **Migración `0020_secreto_zernio_cifrado`**: tres columnas nulas en cada
  tabla de credenciales de canal. Aditiva; corre sola al arrancar. Después,
  al arrancar la app, los secretos que ya tenías se cifran y la columna vieja
  queda vacía; el log dice cuántos (`[boot] N secreto(s) de firma de Zernio
  cifrado(s) en reposo`). La columna vieja se quita en una versión mayor: no
  saltes de una 1.5 directo a esa, pasa antes por la 1.6.
- **Eliminar una conversación** (026). En la bandeja, al fondo de Detalles:
  se borran los mensajes, sus adjuntos (también el archivo) y la ficha; el
  contacto conserva sus notas y su etapa, salvo que marques «Borrar también el
  contacto y su lead». Es irreversible y solo lo ve quien administra el
  negocio. Una cita agendada por venir lo detiene: primero se cancela.
- **El cerebro olvida lo borrado** (026). Con el despacho activo, tras eliminar
  una conversación el CRM manda un evento `conversation.deleted` a la misma
  URL y con la misma firma que un turno (un intento, sin reintentos). Si tu
  cerebro recibe despachos, mira `type` antes de buscar `messages`: un
  cuerpo con `type` no es un turno. Y trata un `conversation.id` nuevo para
  una persona que ya conocías como una conversación nueva. Detalle en
  `specs/021-despacho-estandar/contracts/despacho.md`.
- **En Instagram, Messenger y TikTok el agente ya no escribe con asteriscos**
  (024). El agente incluido y los cerebros externos marcan negritas como en
  WhatsApp; esas redes no las dibujan y el cliente veía `*así*`. Ahora el
  texto de la IA sale plano en esos canales: sin marcas, con `•` en las listas
  y los enlaces como `texto: URL`. WhatsApp no cambia, y lo que escribe una
  persona en la bandeja tampoco.
- **Ventana humana en Instagram y Messenger** (024). Pasadas 24 horas del
  último mensaje del cliente la bandeja ya no esconde el cuadro de texto ni
  pide una plantilla que esos canales no tienen: una persona puede contestar
  hasta 7 días (sale con la etiqueta de agente humano de Meta) y la bandeja
  dice cuánto queda. Pasados los 7 días lo explica en vez de dejar que Meta
  rechace el envío.
- **La IA deja de usar esa etiqueta.** Entre 24 horas y 7 días, en Instagram
  y Messenger, `POST /api/bot/messages` responde 409 `window_closed` (antes
  enviaba con la etiqueta, que Meta reserva a personas). Es lo que ya decían
  `windowOpen` y el contrato del despacho; el agente incluido pasa la
  conversación a una persona, como en WhatsApp.
- **Instagram ya tiene pantalla** (023): Configuración → Instagram. Antes el
  canal solo se podía conectar llamando a la API a mano.
- **Conectar por Zernio es pegar la llave** (023), en Instagram, Messenger y
  TikTok. Vocero encuentra la cuenta con esa llave (y si hay varias, las
  ofrece para elegir), da de alta el webhook en tu Zernio limitado a tus
  cuentas y genera el secreto de firma. Ya no se copia un `accountId` ni se
  captura un secreto. Arregla dos fallos silenciosos: guardar el id del perfil
  en vez del de la cuenta (el webhook respondía 200 y cada mensaje se
  descartaba) y tener un secreto distinto por canal (uno rechazaba todo con
  401).
- **Configuración → Estado** (023): todos los canales encendidos, si están
  conectados, cuándo entró el último mensaje y, por Zernio, cómo están la
  cuenta y el webhook, con un botón para repararlo. Aparece si tienes algún
  canal social encendido.
- La firma de Zernio vale con cualquiera de los secretos de tus canales y con
  el que Zernio tenga para el webhook de esta instancia: un secreto mal
  capturado deja de tumbar un canal.
- Conectar Instagram pasa a ser cosa del propietario, como ya lo eran
  Messenger y TikTok.
- `/api/bot/messages` gana el 409 `message_limit`. En `/api/bot/context` y en
  el despacho, la ventana (`windowOpen`, `windowRemainingMs`,
  `windowExpiresAt`) es la del canal de la conversación; para WhatsApp,
  Instagram y Messenger sigue siendo de 24 horas.

## 1.5.1 — 2026-10-13

Sale antes que la 1.6.0 por un arreglo que no espera: el agente dejaba sin
contestar el segundo mensaje cuando el cliente escribía dos veces seguidas.
Trae también lo que ya estaba en `main` camino a la 2.0.0 (el despacho al
cerebro), que no cambia nada si no tocas tus variables.

### Actualizar desde 1.5.0

Redespliega con la imagen `1.5.1` (compose: `git pull` y
`docker compose up -d`; Coolify: cambia la etiqueta y redespliega). Respalda
la base antes, como siempre. Las migraciones `0016` y `0017` son aditivas y
corren solas al arrancar.

### Cambios

- **Despacho al cerebro** (#89): con `BRAIN_DISPATCH_URL` y `BOT_API_KEY`, el
  CRM le pasa cada turno a tu cerebro externo con un `POST` firmado, en vez de
  que el cerebro reciba el webhook de Meta. Vale para WhatsApp, Instagram y
  Messenger. Mientras está activo, el agente incluido no contesta; si el
  cerebro no recibe el turno, la conversación queda con una persona. La
  tarjeta «Quién responde» y `pnpm doctor` dicen si está activo o qué falta.
  Contrato en `specs/021-despacho-estandar/contracts/despacho.md`.
- **Migración `0016_despacho_al_cerebro`**: crea la tabla `dispatch`. Aditiva;
  corre sola al arrancar y queda vacía si no usas el despacho.
- **El agente ya no deja sin contestar el segundo mensaje** (025). Si el
  cliente escribía otra vez mientras se pensaba la respuesta a lo anterior,
  ese mensaje quedaba detrás de la respuesta y se daba por atendido. Ahora
  quien lleva el turno recuerda qué mensajes debe: con el despacho, el cerebro
  recibe ese mensaje en su propio despacho; con el agente incluido, el modelo
  lo lee después de su propia respuesta y gasta un turno más, solo uno.
- **Si una persona contesta desde la bandeja dentro de la ventana de
  agrupado, el agente incluido ya no contesta encima.** Con el despacho ya era
  así. La IA de la conversación sigue encendida para el siguiente mensaje.
- **Migración `0017_dispatch_message_ids`**: una columna nula en `dispatch`.
  Aditiva; corre sola al arrancar.
- El contrato del despacho gana dos garantías: `messages` nunca llega vacío, y
  un mensaje puede ser anterior a tu última respuesta (deduplica por
  `messages[].id`, como ya pedía).
- Si ya tienes Nea delante del CRM, **no pongas `BRAIN_DISPATCH_URL` todavía**:
  Nea 1.x recibe el webhook por su cuenta y le llegaría cada mensaje dos
  veces. El despacho es para la Nea que lo reciba
  ([nea-agent#37](https://github.com/kevinrivm/nea-agent/issues/37)).

## 1.5.0 — 2026-10-08

Primera versión del plan [docs/plan-1.5-y-2.0.md](docs/plan-1.5-y-2.0.md):
todo lo de aquí se actualiza redesplegando. El agente incluido, Nea y el
contrato `/api/bot/*` no cambian; la arquitectura del agente es tema de 2.0.

### Actualizar desde 1.4.0

Redespliega con la imagen `1.5.0` (compose: `git pull` y
`docker compose up -d`; Coolify: cambia la etiqueta y redespliega). Respalda
la base antes, como siempre.

- **Migración `0015_token_de_ia`**: crea la tabla `ai_credentials`. Aditiva;
  corre sola al arrancar.
- **La IA se configura en Ajustes → IA.** Tus `OPENROUTER_*` del entorno
  siguen valiendo: son el respaldo cuando no hay nada guardado en la
  interfaz. Si pegas una llave en Ajustes, esa manda.
- **Al entrar verás la Guía de inicio** mientras falte un paso o el agente
  siga apagado. El menú funciona igual; es solo la primera pantalla.
- **Webhook de Meta**: al volver a guardar la conexión de WhatsApp, el CRM
  registra su webhook en el número por sí solo. Si usas Nea u otro cerebro
  con override en la WABA, el CRM lo detecta y no lo pisa.
- **Adjuntos**: HTML, SVG y XHTML ya no se aceptan como documento, y lo que no
  sea imagen, audio, video o PDF se descarga en vez de abrirse en el
  navegador.
- `/api/health` trae dos campos nuevos (`features`, `mediaWritable`); los de
  antes no cambian.

### Nuevo

- **Guía de inicio** (#102): primera pantalla con los pasos (agente,
  proveedor de IA, WhatsApp y, con `AGENDA=on`, agenda), pistas de lo que
  falta y el botón «Encender». Solo para dueños y administradores.
- **Ajustes → IA** (#100): proveedor (OpenRouter u otro compatible con
  OpenAI), modelo y llave cifrada, con «Probar conexión» y «Traer modelos».
  La llave se pausa sola si el proveedor responde 401 o 402 y la app lo
  avisa con un enlace para arreglarlo.
- **Webhook automático y desconectar el número** (#98): guardar la conexión
  registra el webhook en Meta; «Registrar en Meta» reintenta; «Desconectar»
  suelta el número sin tocar la bandeja.
- **Menú agrupado y Ajustes en secciones** (#104): Trabajo, Agente,
  Resultados y Ajustes; dentro de Ajustes, Canales, Agente y Negocio.
- **Plantillas explicadas** (#95): para qué sirven, ejemplos, idiomas con
  nombre, vista previa y avisos de rechazo previsible; un ejemplo realista
  por variable. **29 monedas** agrupadas en Marca.
- **`pnpm init-env` y `pnpm doctor`** (#97): el `.env` con los secretos ya
  generados, y una comprobación línea por línea del entorno, la base, el
  volumen y la conexión con Meta.
- **Manifests para Render, Fly y Railway** (#99), con botón «Deploy to
  Render».
- **`AGENTS.md`** (#94): la guía neutral del repo para cualquier asistente o
  persona; `CLAUDE.md` delega en ella.
- **Respuestas de botón** (#101): los botones de plantilla y las respuestas
  interactivas entran a la bandeja como texto, abren la ventana de 24 h y
  llegan al agente.

### Cambió

- `/api/health` dice qué banderas están encendidas y si el volumen de
  adjuntos se puede escribir (#96).
- La imagen deja fuera los snapshots de `drizzle/meta` (1.2 MB) (#96).
- Next 15.5.27 en el lockfile; `pnpm audit --prod` pasa de 33 a 21 entradas,
  todas de desarrollo o transitivas (#101).
- El interruptor del Agente solo se bloquea para encender sin IA; apagar se
  puede siempre (#100).
- El reloj de la agenda ya no se corta en pantallas chicas (#95).

### Corregido

- Adjuntos servidos con `nosniff` y `CSP sandbox`; `inline` solo para tipos
  previsualizables (#101).
- Los fixtures de pruebas usan un número ficticio (#101).

## 1.4.0 — 2026-09-30

### Actualizar desde 1.3.0

Actualizar es redesplegar: no hay variables obligatorias nuevas ni nada que
reconectar. Respalda la base antes, como en cualquier actualización.

- **Cómo.** En Coolify, con la app que construye desde el repo (la de la guía
  hasta 1.3.0), redespliega. Con docker compose, `git pull` y
  `docker compose up -d`: el compose ahora descarga la imagen publicada. Con
  `--build` la sigue construyendo desde el código, que es lo que necesitas en
  un VPS ARM (la imagen es `linux/amd64`) o si tu fork tiene cambios propios.
- **Migraciones.** Corren solas al arrancar el contenedor, sin
  Pre-Deployment Command. Hay dos nuevas, y las dos solo agregan:
  - `0013_nombre_del_contacto`: la columna `contact.name_source`.
  - `0014_anuncio_de_origen`: la columna `ad_attribution.image_asset_id`, su
    llave foránea a `media_asset` y un índice.

  Van en una sola transacción: si una falla no queda ninguna, la app no
  arranca y el log dice `[migrate] falló tras varios intentos`. Si tu fork
  tiene migraciones propias posteriores a la `0012`, comprueba después que
  existan esas dos columnas: el migrador salta en silencio toda migración
  cuyo `when` no sea mayor que el de la última aplicada. Si falta una, corre a
  mano su SQL de `drizzle/`.
- **Nombres de contacto.** El nombre ahora sigue al perfil de WhatsApp, salvo
  que lo haya escrito una persona en el CRM. La `0013` deja como «del perfil»
  todos los contactos que ya existían: uno que renombraste a mano tomará su
  nombre de WhatsApp la próxima vez que escriba. Para conservar esos nombres,
  corre esto en la consola de Postgres justo después de actualizar (antes la
  columna no existe; con docker compose,
  `docker compose exec postgres psql -U postgres -d vocero`):

  ```sql
  UPDATE "contact" SET "name_source" = 'manual';
  ```

  Con eso ningún contacto viejo sigue a su perfil; los nuevos, sí. Quien
  escriba entre el arranque y el `UPDATE` ya habrá tomado su nombre de perfil.
- **Adjuntos, logo e icono.** La imagen los guarda en `/data/media` (trae
  `MEDIA_DIR=/data/media`) y arranca como root solo para darle el volumen de
  `/data` al usuario de la app. Qué hacer según cómo esté tu contenedor:

  | Tu instancia en 1.3.0 | Qué hacer |
  |---|---|
  | `MEDIA_DIR` sin definir o `./.dev-media` (la guía y el `.env.example` de 1.3.0) | Quita `MEDIA_DIR` si la tienes y monta un volumen en `/data` si aún no hay (en Coolify, un persistent storage). No hay nada que rescatar: esa ruta no era escribible y guardar un adjunto, el logo o el icono fallaba. |
  | Volumen en `/data/media`, con `MEDIA_DIR=/data/media` (la nota del `.env.example` de 1.3.0) | No muevas el volumen: 1.4.0 usa esa misma ruta y le arregla los permisos al arrancar. `MEDIA_DIR` ya sobra. Para montarlo en `/data`, como dice la guía nueva, primero pasa su contenido a una carpeta `media/` dentro del volumen. |
  | `MEDIA_DIR=/data/media` sin volumen | Tus archivos están dentro del contenedor y el redeploy los borra. Sácalos antes de actualizar (`docker cp <contenedor>:/data/media ./media`); con el volumen ya en `/data`, devuélvelos (`docker cp ./media/. <contenedor>:/data/media`) y reinicia la app para que el contenedor les dé dueño. |
  | docker compose | Nada: el compose nuevo monta el volumen `vocero_app_data` en `/data`. El de 1.3.0 no montaba volumen para la app, así que no había archivos guardados. |

  La imagen ya no declara `USER`: `docker exec` entra como root. Para actuar
  como la app, `docker exec -u vocero …`.
- **Variables.** Ninguna obligatoria nueva.
  - `BRAIN_HEALTH_URL` (opcional): el `/health` de tu cerebro externo, p. ej.
    `http://nea:8000/health`, para la tarjeta «Quién responde a tus
    clientes». Tiene que ser una URL `http://` o `https://` completa; si no
    lo es, la tarjeta lo marca como problema de configuración y el resto de
    la app sigue funcionando ([#74]). Vacía cuenta como no definida.
  - `SOURCE_COMMIT` escrito a mano en la plataforma: si el build no trae su
    propio commit, la barra lo marca «commit sin verificar» y `/api/health`
    responde `"commitVerified":false`. Quítalo, o pásalo como build arg en
    cada build (README → Versiones). La imagen publicada ya trae el suyo.
  - Solo docker compose: `VOCERO_CRM_VERSION` elige la versión de la imagen
    (por defecto, la de esta versión). Y el compose ahora le pasa a la app
    `CHANNELS`, `AGENDA`, `ATRIBUCION`, `BOT_API_KEY` y `BRAIN_HEALTH_URL`: en
    1.3.0 no le llegaban, así que lo que tengas escrito de ellas en tu `.env`
    empieza a surtir efecto.
- **Banderas.** `AGENDA`, `ATRIBUCION` y `CHANNELS` no cambian de nombre y
  siguen apagadas por defecto. Cambia lo que cubre `ATRIBUCION`: de qué
  anuncio llegó cada conversación (titular, texto, creativo, enlace) se guarda
  y se ve siempre, con o sin la bandera. Sin ella no se guarda el `ctwa_clid`
  ni se le reporta nada a Meta.
- **Override del webhook (cerebro externo o modo agencia).** En 1.3.0, cada
  vez que guardabas la conexión en Configuración → WhatsApp (o rotabas el
  token) se re-suscribía la app sin cuerpo, que es como Meta borra el
  override de callback de la WABA. 1.4.0 ya no lo hace, pero no devuelve uno
  que ya se perdió: revisa `GET /{WABA_ID}/subscribed_apps` y, si falta
  `override_callback_uri`, vuelve a ponerlo con la URL de quien debe recibir
  los webhooks (la llamada está en README → modo agencia, paso 4).
- **Si conectas tu propio cerebro por `/api/bot/*`.**
  - Límite nuevo: primero se autentica y después se cuenta. Con la llave
    buena hay 1200 llamadas por minuto (antes 600, contadas antes de mirar la
    llave). Las fallidas, sin llave o con una mala, se frenan por IP: pasadas
    30 en un minuto responden `429 rate_limited` («Demasiados intentos
    fallidos») en vez de `401`. Si tu bot recibe ese 429, revisa su llave.
  - `GET /api/bot/availability` sin `limit`, `perDay` ni `days` ahora
    devuelve los defaults del contrato (12 huecos, 3 por día, 5 días); antes,
    un solo hueco.
  - Lo demás es aditivo (`booking` en el contexto, `date` y `query` en los
    huecos): un bot que no lee los campos nuevos no nota nada.
- **Imagen publicada.** `ghcr.io/kevinrivm/vocero-crm:1.4.0`, solo
  `linux/amd64`, con el commit horneado. Es el camino nuevo para instalar
  ([INSTALL-IA.md](INSTALL-IA.md)). Una instancia que construye desde el repo
  puede seguir así. Si la pasas a la imagen con otra app de Coolify, su
  volumen de `/data` es otro: copia los archivos antes de apagar la vieja.

### Nuevo

- **Resultados** (`/results`, en el menú, sin bandera): ventas, origen y
  anuncios, el agente y lo que se está cayendo, contra el periodo anterior.
  Todo sale de la base propia: sin gasto publicitario ni conectores, y el
  Laboratorio no cuenta. Las citas del agente, solo con `AGENDA`. Los días se
  cortan en la zona de la agenda; si no hay agenda configurada, en
  `America/Mexico_City`. ([#70])
- **De qué anuncio llegó cada conversación**, sin bandera: marca «Anuncio ·
  titular» y filtro «Anuncios» en la bandeja; tarjeta con el creativo, el
  texto y el enlace en el panel del contacto y en el cajón del trato. La
  imagen del creativo se copia al volumen (solo de hosts de Meta, hasta
  300 KB). Solo WhatsApp. ([#67])
- **Calendario de Citas** (con `AGENDA`): vistas Día, Semana, Mes y Lista en
  la zona del negocio, panel de la cita con «Abrir conversación», reprogramar
  con todos los huecos de la ventana y bloquear un horario tocando la
  rejilla. `GET /api/bookings` acepta `from` y `to` (hasta 92 días); sin
  ellos responde igual que antes. ([#66])
- **«Quién responde a tus clientes»**, arriba de la pantalla Agente: el
  agente incluido, tu cerebro externo o los dos, con aviso rojo porque el
  cliente recibiría dos respuestas. `GET /api/agent/brain-status`. ([#69])
- Para tu bot, con `AGENDA`: `GET /api/bot/context` trae las citas del lead
  (`booking`), y `GET /api/bot/availability` con `date=AAAA-MM-DD` da las
  horas libres de ese día, con `query` diciendo hasta dónde llega lo
  consultado. ([#65], [#71])
- El logo que subes se ve en la barra lateral, en el login y en la vista
  previa de Configuración → Marca. ([#64])
- La imagen de Docker se construye en cada PR y se publica en GHCR con cada
  tag. ([#68])
- `/api/health` dice si el commit salió del build (`commitVerified`). ([#65])

### Cambió

- La barra lateral es azul marino en los dos temas, y el tema oscuro sube la
  página un escalón sobre ella: diálogos y cajones flotan, su texto pasa AA de
  contraste y el foco por teclado se ve. Con un acento propio claro (verde,
  amarillo…), la tinta de botones y distintivos pasa de blanco a casi negro
  cuando el blanco no llega a 4.5:1. ([#64], [#72])
- El Agente y «IA en esta conversación» usan el mismo interruptor, con el
  pomo dentro de la pista. ([#64])
- El nombre del contacto sigue a su perfil de WhatsApp, salvo que lo haya
  escrito una persona. ([#56])
- `/api/bot/*` autentica antes de contar: 1200 llamadas por minuto con llave
  válida y 30 fallidas por minuto por IP. ([#73])
- `ATRIBUCION` ya no decide si ves el anuncio de origen: solo el `ctwa_clid`,
  la Conversions API y Configuración → Anuncios. ([#67])
- La imagen trae `MEDIA_DIR=/data/media` y un entrypoint que deja `/data`
  escribible antes de bajar al usuario de la app. ([#63])
- La insignia de versión marca «commit sin verificar» cuando el commit no
  salió del build. ([#65])
- docker compose usa la imagen publicada, `--build` la construye desde el
  código, y ahora le pasa a la app `CHANNELS`, `AGENDA`, `ATRIBUCION`,
  `BOT_API_KEY` y `BRAIN_HEALTH_URL`.

### Corregido

- Cuando el patrón de respaldo detecta que el cliente pide un humano, el
  agente le avisa antes del traspaso («Claro, te comunico con una persona del
  equipo. En breve te responden.»); antes lo traspasaba sin mandarle nada.
  ([#65])
- El agente incluido reserva el horario que el cliente elige; antes no
  acertaba el instante y la conversación entraba en bucle. ([#54])
- A un contacto sin teléfono (solo BSUID) se le responde; antes Meta
  devolvía 131026. ([#57])
- Con Postgres fuera de UTC, un saliente enseñaba otra hora en el hilo que en
  la lista. Las filas escritas antes conservan su valor; en Docker nunca
  pasó. ([#58])
- En la instalación por defecto, guardar un adjunto, el logo o el icono
  fallaba por permisos. ([#63])
- Guardar la conexión de WhatsApp, o rotar el token, borraba el override de
  callback de la WABA y dejaba sin mensajes a un cerebro externo. ([#63])
- La prueba de conexión de Google Calendar daba 403 con credenciales
  correctas, y un cambio de credenciales de Google o Zoom tardaba hasta una
  hora en surtir efecto. ([#55])
- A «¿mañana en la tarde?» tu bot solo veía las primeras horas del día:
  `/api/bot/availability` ignoraba `date`. ([#71])
- `GET /api/bot/context?waIdentity=bsuid:…` respondía 404 a quien escribió
  primero con teléfono. ([#73])
- 600 llamadas por minuto sin llave dejaban a tu bot en 429. ([#73])
- Calendario: el bloqueo tomaba la hora del navegador, reprogramar ofrecía
  solo 12 huecos, cada evento recalculaba la disponibilidad y la lista se
  quedaba en las últimas 200 citas. ([#66])
- El pomo del interruptor del Agente no se veía y, encendido, se salía de la
  pista. ([#56], [#64])

Gracias a @Diony7004, @federicorv25, @fondeur27-09-73, @dev-bahari,
@davidcaroo y @dean-wya por los reportes, los diagnósticos y el código.

## 1.3.0 y anteriores

Sin entrada aquí: lo anterior está en el tag
[`v1.3.0`](https://github.com/kevinrivm/vocero-crm/tree/v1.3.0) (2026-09-01).

[#54]: https://github.com/kevinrivm/vocero-crm/pull/54
[#55]: https://github.com/kevinrivm/vocero-crm/pull/55
[#56]: https://github.com/kevinrivm/vocero-crm/pull/56
[#57]: https://github.com/kevinrivm/vocero-crm/pull/57
[#58]: https://github.com/kevinrivm/vocero-crm/pull/58
[#63]: https://github.com/kevinrivm/vocero-crm/pull/63
[#64]: https://github.com/kevinrivm/vocero-crm/pull/64
[#65]: https://github.com/kevinrivm/vocero-crm/pull/65
[#66]: https://github.com/kevinrivm/vocero-crm/pull/66
[#67]: https://github.com/kevinrivm/vocero-crm/pull/67
[#68]: https://github.com/kevinrivm/vocero-crm/pull/68
[#69]: https://github.com/kevinrivm/vocero-crm/pull/69
[#70]: https://github.com/kevinrivm/vocero-crm/pull/70
[#71]: https://github.com/kevinrivm/vocero-crm/pull/71
[#72]: https://github.com/kevinrivm/vocero-crm/pull/72
[#73]: https://github.com/kevinrivm/vocero-crm/pull/73
[#74]: https://github.com/kevinrivm/vocero-crm/pull/74
