# Biblioteca de agentes · CRM 1.14.0

O proprietário pode criar um agente do zero, escolher um dos 20 perfis ou copiar uma das seis equipes. A equipe inicial anterior continua disponível em uma central vazia. A biblioteca mantém seus próprios exemplos fictícios. Cada cópia ganha identificador independente e permite mudar o nome, a foto, as instruções e as permissões. A chave do modelo serve para localizar o retrato e os cenários originais.

## Configuração

1. Em **Agentes de IA → Biblioteca de agentes**, filtre a especialidade ou procure uma habilidade. Em **Ver perfil**, confira atribuições, limites, exemplo, permissões e cenários. Em **Equipes prontas**, confira cada perfil em **Ver fluxo**.
2. Escolha **Usar modelo** ou **Usar equipe**. Confira a empresa sugerida, o atendimento humano e os recursos da organização. O diagnóstico lê a configuração local. Ele não testa credenciais externas. Conhecimento e catálogo são consultados pelo agente de acordo com suas permissões, sem copiar preços para o modelo.
3. Use **Somente laboratório** para experimentar ou escolha uma conexão, um funil e uma etapa. As regras iniciais cobrem o dia inteiro. Revise palavras-chave, prioridades, horários e destinatários antes de publicar. Os modelos não alteram o modo dos canais.
4. Em **Revisar configuração**, confira alertas de sobreposição antes de adicionar ao rascunho. A cópia permanece em memória até a publicação explícita da equipe. Ao sair da página, o rascunho pode ser perdido.
5. Teste as respostas em **Laboratório → Testes dos modelos**. Para testar o roteamento da equipe use o Simulador, as Jornadas ou os Cenários críticos, com o canal, funil e etapa correspondentes. Uma transferência depende das regras e da mensagem recebida. A ordem apresentada na equipe é uma sugestão de percurso.

## Operação

Na simulação isolada, a cópia do perfil atende no canal de teste independente de escala e ativação. A geração e a avaliação podem consumir créditos. A nota não aprova a publicação. Preços ausentes permanecem indicados como pendentes. A simulação não emite cobrança, cria reunião nem envia mensagem ao cliente.

O modo Automático de uma conexão real pode enviar respostas quando a equipe é publicada. Ações dos modelos iniciam sob revisão. Para agendar com Clara, confira a Agenda e a integração Google, a autorização de agendamento automático com confirmação, a etapa de destino permitida e a regra no canal. Valem os prazos mais restritivos. A escolha do modelo não autoriza cobranças ou descontos, nem cria campanhas, lembretes de vencimento ou disparos proativos.

## Compatibilidade

Não há migração de banco. A configuração de agentes aceita os campos opcionais de política `template` e `hidePortrait`. O teste usa a operação `simulate` com índice de cenário validado no servidor. O diagnóstico é restrito ao proprietário em `GET /api/agent/catalog-resources`. A resposta não inclui credenciais nem documentos.

## Gestão individual · 1.14.1

Em **Meus agentes**, pausar e reativar mantêm a configuração de roteamento. Duplicar cria um perfil pausado com ID independente e sem autorizações automáticas, regras ou transferências. O limite é de 40 perfis.

A confirmação de remoção lista regras, transferências e cenários críticos afetados. Um agente disponível pode receber essas referências se os fluxos forem compatíveis com suas permissões. Transferências para si mesmo são removidas. Sem substituto, excluem-se as regras simples e vínculos afetados do rascunho. Nos fluxos condicionais, preservam-se os outros ramos e encaminham-se os destinos removidos à equipe humana sem executar ações.

As mudanças só entram em vigor após publicar a equipe. A remoção não apaga a biblioteca, o histórico ou os registros financeiros e não reatribui conversas anteriores.
