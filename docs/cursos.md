# Cursos e treinamentos

1. Em Configurações → Módulos, ative Portal do cliente e Cursos e treinamentos. Use uma conta de proprietário ou administrador com permissão para configurar o CRM e sem filtro de atendimento.
2. Abra Cursos e treinamentos → Editor de cursos. Cadastre título, capa, instrutor, módulos e aulas. Ao habilitar o certificado, o aluno poderá imprimi-lo após marcar todas as aulas como concluídas. A conclusão de cada aula é declarada pelo aluno. Se houver prova, o certificado também depende da aprovação.
3. Cole o link HTTPS de cada vídeo. O YouTube aceita links de vídeo, youtu.be, Shorts e live. No Vimeo não listado, preserve o código privado do link. No Bunny Stream copie o endereço de reprodução ou incorporação com biblioteca e identificador do vídeo. Também são aceitos Cloudflare Stream e arquivos MP4 via HTTPS. A hospedagem do vídeo continua no provedor. Configure nele a permissão para incorporar no domínio do portal. Links temporários precisam ser renovados antes de expirar.
4. Em Transcrição e criação com IA, cole o texto da aula ou importe TXT, SRT ou VTT de até 60 mil caracteres. Para navegar no vídeo, use tempos como 02:15. Também pode enviar um áudio de até 20 MB ao provedor de transcrição habilitado. O texto retornado pode vir sem marcações de tempo. Não há download automático do vídeo. Revise a proposta de aula e exercícios antes de substituir título e descrição. O tutor usa o texto e a transcrição da aula autorizada e pode indicar um trecho, ler a resposta pelo navegador e abrir um formulário de suporte para o aluno enviar. Consultas e transcrições podem gerar custos. Evite informações sensíveis.
5. Publique e abra Matrículas e acessos. A regra individual usa um participante ativo do portal. Os convites de boas-vindas são opcionais na criação de uma matrícula individual vigente. O WhatsApp requer permissão de envio e conversa individual recente. A regra por plano depende do módulo de serviços e do contrato ativo do cadastro vinculado. A vigência limita o acesso. Outra regra válida mantém o acesso mesmo quando uma delas é revogada.
6. No Portal → Meus cursos, o aluno pode retomar uma aula, fazer anotações privadas, consultar os materiais e ver certificados. O catálogo pode mostrar cursos publicados sem expor as aulas a quem ainda não recebeu acesso. A posição de reprodução depende dos eventos disponibilizados pelo provedor.
7. A Agenda da equipe mostra o início e o término definidos nas regras de acesso. Meu Dia sinaliza períodos prestes a terminar. Resultados mostra atividade dos últimos 30 dias e certificados emitidos.

## Trilhas e certificados

No Editor de cursos, use **Trilha e avaliação** para definir o nome da trilha, o pré-requisito e a prova. Em **Certificado**, habilite a emissão, escolha Clássico ou Moderno e confira a prévia ao alterar a cor, a instituição, o título, a mensagem ou a identificação do responsável. A assinatura é textual.

No portal, **Meus cursos** mostra o andamento por trilha e o acesso ao certificado de cada curso concluído. **Certificados** reúne os documentos emitidos. Abra um cartão para imprimir ou salvar em PDF e use o QR ou o link para validar o registro.

A migração 0210 acrescenta o modelo à emissão. Alterar o modelo do curso preserva as emissões anteriores. Documentos sem modelo usam o estilo clássico. A logo e o nome padrão seguem a marca atual do CRM quando a instituição não foi preenchida.

## Verificação local

Com o simulador de teste atualizado e sem outros usuários de teste temporários, execute `node scripts/local/testar-cursos.mjs --browser`. O teste cria registros temporários e limpa os dados ao final. Os vídeos são simulados. Verifique a política de incorporação, áudio, controles e retomada com um vídeo da sua própria conta antes de abrir o curso aos clientes.

## Cronograma consolidado na versão local 2.22.0

Os marcos abaixo descrevem funcionalidades acumuladas. A 2.16.0 foi distribuída separadamente. A atualização local inclui as migrações 0207, 0208 e 0209 e preserva matrículas e certificados anteriores.

| Marco | Onde encontrar | Comportamento |
| --- | --- | --- |
| 2.17.0 | Portal → Meus cursos | O progresso, as anotações, a retomada e os acessos foram antecipados na 2.16.0. O player agora permite avanço opcional sem marcar conclusão automática e controle de velocidade em MP4. |
| 2.18.0 | Cursos → Aprendizagem | Regras de e-mail e tarefa desligadas por padrão. As ofertas comerciais verificam contrato, pagamento e vigência. |
| 2.19.0 | Editor de cursos | Organize trilhas e pré-requisitos, defina nota mínima, tentativas e textos do certificado. O QR contém o endereço público de validação. Quem obtiver o código poderá consultar aluno, título, carga horária, data e assinatura impressa. |
| 2.20.0 | Editor e tutor da aula | Prepare conteúdo com IA, revise antes de salvar e ofereça ao aluno referências, leitura em voz alta e contato com suporte. |
| 2.21.0 | Visão geral e Aprendizagem | Confira indicadores por curso e aula, matrículas, notas, dúvidas e receita, exporte o CSV e solicite análise de IA. |
| 2.22.0 | Loja e marca | Configure identidade, pacotes de cursos, assinaturas e cupons pelo [guia de venda](commerce-academy.md). |

### Limites e operação

- O ciclo de acompanhamento roda a cada dez minutos fora do simulador. O primeiro lembrete exige matrícula individual há pelo menos três dias. A interrupção exige sete dias sem atualizar o progresso. A tarefa é destinada ao gestor que salvou a regra, após duas tentativas sem aprovação. O aviso de novas aulas considera matrícula individual ou atividade anterior. O CRM verifica o acesso atual antes de agir. Não há reenvio automático após falha.
- A contagem de matrículas semanais considera regras individuais ainda cadastradas. As já existentes recebem a data da migração. O tempo assistido é estimado com o player em movimento. Inatividade não comprova desistência. As métricas não usam notas privadas nem armazenam o texto das perguntas.
- A receita soma os valores confirmados de planos com oferta, incluindo outros serviços desses pacotes. Não é uma divisão da receita entre aulas. Para validar integrações, use contas de teste antes de abrir vendas ou ligar notificações.
