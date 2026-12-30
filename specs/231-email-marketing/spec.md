# E-mail marketing integrado ao CRM

O time comercial pode selecionar contatos com autorização específica, criar mensagens, acompanhar os envios e relacionar os cliques a negócios no funil. A empresa escolhe o servidor SMTP e decide quando habilitar os disparos. A instalação começa com os envios desativados.

## Critérios de aceite

1. A empresa ativa **E-mail marketing** em Configurações → Módulos. A página e as APIs autenticadas exigem o módulo ativo, acesso ao E-mail marketing, operação de Contatos e ausência de restrição de conversas ou conexões. O perfil define separadamente criação, edição, envio e análise. Configurar o remetente exige operar E-mail marketing e Configurações. Desativar preserva dados e descadastros, desliga o envio e pausa campanhas e jornadas até a retomada explícita.
2. Em **Público**, combinar até cinco condições por etiqueta, compras, recência e UF. Salvar condições dinâmicas e explicar exclusões. Registrar evidência na ficha do contato ou em Público. A autorização vale para aquele endereço e contato dentro da empresa e independe do WhatsApp.
3. Montar o conteúdo com blocos arrastáveis, salvar blocos e modelos, personalizar o texto e conferir prévias para celular e computador. O teste SMTP vai apenas ao usuário autenticado e fica fora dos relatórios.
4. Conferir novamente público, remetente e conteúdo ao confirmar. Enviar agora ou agendar em horário de Brasília. Uma campanha manual aceita uma única mensagem por endereço. Pausar e retomar preservam as entregas anteriores.
5. Comparar três assuntos ou três conteúdos, com grupos aleatórios sem sobreposição. A amostra vai de 3% a 90%. O restante aguarda a decisão após 4, 12, 24, 48 ou 72 horas do fim do processamento da amostra. Cada grupo precisa de 100 aceites para escolha automática. Sem taxa positiva isolada mais alta, a equipe escolhe.
6. Aplicar uma etiqueta de entrada a um contato autorizado inicia a jornada ativa. Após o envio e a espera, o clique gera uma tarefa e a ausência de clique aplica outra etiqueta. Uma retirada de autorização interrompe o acompanhamento. Exigir operação de Tarefas e leitura do funil para administrar jornadas.
7. Separar aceite SMTP, entrega confirmada, abertura estimada, clique, descadastro, devolução e reclamação. Mostrar compras e receita apenas a quem tem leitura de Resultados e do funil. Atribuir cada negociação a uma única campanha pelo último clique elegível.

A configuração, as regras de uso e os limites estão no [guia da equipe](../../docs/email-marketing.md). A confirmação de entrega por terceiros requer um [callback compatível](contracts/api.md).
