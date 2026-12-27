# Padrão visual 5.0 do CRM

## Escopo

A área autenticada compartilha navegação, espaço útil, foco de teclado, tipografia, títulos, indicadores e superfícies. A marca e o tema da organização continuam configuráveis. As páginas públicas e a plataforma de contratação ficam fora deste escopo.

## Estados e comportamento

- A Caixa de entrada permite alternar entre lista completa e fotos. As fotos levam a identificação do canal e o número de mensagens não lidas disponível. Se o provedor só informa a existência de mensagens novas, exibir um ponto. Um contato sem imagem usa iniciais.
- A pesquisa da lista preserva o filtro ao minimizar. A busca do histórico usa as mensagens da conversa selecionada, incluindo legendas e nomes de arquivos, e salta para o item sem trocar de conversa.
- A lista e o painel de detalhes têm preferências distintas por organização e usuário no navegador. O modo foco é temporário. Fechar os detalhes em tela estreita preserva a preferência do computador. Quando o navegador bloqueia armazenamento local, as ações devem continuar disponíveis durante a sessão.
- Ações de atendimento, dados comerciais e integrações seguem a autorização do registro. As etiquetas de conversa e contato mantêm seus respectivos vínculos. O grupo conserva os controles próprios. O modo compacto não altera a ordenação nem carrega uma segunda lista.
- Meu dia, Tarefas, Agenda, Funis de vendas, Contatos e Resultados usam os registros do CRM e respeitam o escopo do usuário. O cadastro pela coluna do funil parte de uma etapa aberta e reutiliza o cadastro existente.
- Notificações usam a mesma fila do atendimento e os lembretes de ações. A navegação entre módulos mantém a identidade da organização.

## Meu perfil, tarefas e leitura de mensagens na versão 5.1.1

- Em Meu perfil, a pessoa vê sua foto, nome, função, e-mail e mês de cadastro no CRM. Cada campo de acesso abre seu próprio diálogo. A foto pode voltar ao Gravatar. Alterar a senha revoga as outras sessões após confirmação.
- A preferência de aparência é a mesma do menu de perfil e vale no navegador atual. Alternar entre os temas claro e escuro preserva as demais preferências. Notificações mostram apenas os assuntos permitidos na conta e separam a seleção da conta do estado do dispositivo.
- Na listagem de tarefas, mostrar a lista, as etiquetas da tarefa, as etiquetas vinculadas da Central e a pessoa responsável, nessa ordem. Um item ausente não reserva espaço. A cor da etiqueta ocupa o fundo inteiro, com ponto na cor escolhida, contorno e texto de alto contraste.
- Abrir a conversa na primeira entrada ainda não lida, conforme o contador compartilhado do CRM, ou no fim se não houver pendência. O histórico precisa chegar antes da marcação de leitura. Uma busca, uma referência específica ou a rolagem da pessoa têm preferência sobre o posicionamento inicial.
- Validar a [experiência da versão 5.1.1](../../tests/e2e/experiencia-5.1.1.md) e os [anexos nos comentários](../193-task-comment-files/spec.md). A migração 0236 é necessária para os anexos.

## Validação

Seguir o [roteiro da experiência](../../tests/e2e/experiencia-5.md) no simulador. Não são necessárias migrações adicionais do banco para esta mudança.
