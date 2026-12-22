# Cursos e treinamentos

1. Em Configurações → Módulos, ative Portal do cliente e Cursos e treinamentos. Use uma conta de proprietário ou administrador com permissão para configurar o CRM e sem filtro de atendimento.
2. Abra Cursos e treinamentos → Editor de cursos. Cadastre título, capa, instrutor, módulos e aulas. Ao habilitar o certificado, o aluno poderá imprimi-lo após marcar todas as aulas como concluídas. A conclusão é declarada pelo aluno.
3. Cole o link HTTPS de cada vídeo. O YouTube aceita links de vídeo, youtu.be, Shorts e live. No Vimeo não listado, preserve o código privado do link. No Bunny Stream copie o endereço de reprodução ou incorporação com biblioteca e identificador do vídeo. Também são aceitos Cloudflare Stream e arquivos MP4 via HTTPS. A hospedagem do vídeo continua no provedor. Configure nele a permissão para incorporar no domínio do portal. Links temporários precisam ser renovados antes de expirar.
4. Inclua na descrição da aula o conteúdo que servirá de referência para o tutor. O tutor consulta o provedor de IA da instalação sob demanda e pode gerar custos. Ele não transcreve o vídeo. Não coloque segredos no conteúdo.
5. Publique e abra Matrículas e acessos. A regra individual usa um participante ativo do portal. Os convites de boas-vindas são opcionais na criação de uma matrícula individual vigente. O WhatsApp requer permissão de envio e conversa individual recente. A regra por plano depende do módulo de serviços e do contrato ativo do cadastro vinculado. A vigência limita o acesso. Outra regra válida mantém o acesso mesmo quando uma delas é revogada.
6. No Portal → Meus cursos, o aluno pode retomar uma aula, fazer anotações privadas, consultar os materiais e ver certificados. O catálogo pode mostrar cursos publicados sem expor as aulas a quem ainda não recebeu acesso. A posição de reprodução depende dos eventos disponibilizados pelo provedor.
7. A Agenda da equipe mostra o início e o término definidos nas regras de acesso. Meu Dia sinaliza períodos prestes a terminar. Resultados mostra atividade dos últimos 30 dias e certificados emitidos.

## Verificação local

Com o simulador de teste atualizado e sem outros usuários de teste temporários, execute `node scripts/local/testar-cursos.mjs --browser`. O teste cria registros temporários e limpa os dados ao final. Os vídeos são simulados. Verifique a política de incorporação, áudio, controles e retomada com um vídeo da sua própria conta antes de abrir o curso aos clientes.

## Cronograma original e situação na 2.16.0

Os números da tabela identificam os marcos propostos. A única versão do módulo preparada para esta distribuição é a 2.16.0. Recursos antecipados não equivalem à conclusão das etapas.

| Marco | Já disponível no código | Critérios restantes para validação |
| --- | --- | --- |
| 2.16.0 · Estrutura | Catálogo, editor, módulos, aulas, materiais e player com modo teatro e tela cheia. | Conferir incorporação e retomada com vídeos reais de cada provedor e nos dispositivos dos alunos. |
| 2.17.0 · Área do aluno | Portal, anotações, progresso, matrículas, vigência e revogação. | Recursos centrais antecipados. Conferir com alunos de teste o isolamento, o acesso por mais de uma regra e a expiração. |
| 2.18.0 · Integrações | Acesso por serviço com contrato ativo, convite opcional, períodos na Agenda e vencimentos no Meu Dia. | Validar liberação por pagamento confirmado e estorno sem duplicar matrículas, link no serviço, lembretes por inatividade, aviso de novas aulas e tarefas de suporte. |
| 2.19.0 · Avaliações | Certificado imprimível por conclusão declarada. | Implementar trilhas, pré-requisitos, provas com nota e tentativas, modelo de certificado personalizável e validação pública por código e QR. |
| 2.20.0 · IA | Tutor textual com o conteúdo autorizado da aula. | Incorporar transcrições, referências a trechos, criação assistida de aulas e exercícios, voz e encaminhamento ao suporte. Verificar privacidade e custo. |
| 2.21.0 · Análise | Painel de atividade, conclusão por curso, evolução de certificados e integração com Resultados. | Medir evasão, evolução de matrículas, tempo assistido quando disponível, notas, dúvidas e receita. Validar relatórios e recomendações com IA. |
| 2.22.0 · Comercialização | O portal reutiliza a marca da instalação. | Implementar venda de cursos, assinaturas, pacotes, cupons, integração financeira e fiscal e personalização avançada da escola. Testar compra, renovação, cancelamento e reembolso em ambiente de teste. |

Antes de anunciar cada marco, registrar testes dos acessos permitidos e negados, conferir as telas no celular e no desktop e separar simulação de homologação externa.
