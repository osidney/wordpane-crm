# Automações do Instagram

A organização ativa o módulo e gerencia as regras para a conexão Instagram existente, oficial ou Zernio. Escolhe a publicação, palavras-chave, resposta privada, resposta pública opcional, funil e etapa de entrada. Para movimentar uma negociação existente, seleciona explicitamente sua etapa de origem. Uma continuação opcional reconhece a resposta no Direct, confere a etapa atual e move para a próxima etapa do funil.

A caixa de comentários mostra os eventos recebidos depois da integração e permite responder pela conta conectada. Os resultados distinguem ações de funil, respostas e falhas. A conexão original de cada regra e o ID do evento são persistidos por organização. O CRM só marca uma mensagem como enviada após o provedor confirmar. Uma reserva persistida impede duplicação mesmo quando a entrega do webhook se repete.

Em Resultados, o operador pode filtrar por período, automação e engajamento. O relatório mostra participantes distintos, mensagens automáticas confirmadas, respostas recebidas, respostas públicas, ações de funil e falhas. O CRM atribui uma resposta do Direct ao contato com a mesma conta profissional e ao último primeiro envio automático nos sete dias anteriores, inclusive quando o texto não tem a palavra-chave configurada para continuar o fluxo. A conversa vinculada pode ser aberta na Caixa de entrada para acompanhamento conforme a janela de atendimento.

O construtor oferece variáveis na primeira mensagem privada, na resposta pública e na continuação. As opções são primeiro nome, nome completo, usuário do participante, conta conectada e nome da automação. A prévia simula um perfil completo, apenas o usuário e a ausência dos dois. Quando o nome está ausente, pode ser substituído pelo @; se também não houver usuário, a mensagem usa a alternativa escolhida ou omite a variável. O formato `{{usuario|você}}` define uma alternativa explícita.

O módulo ativo oferece um atalho no menu principal para perfis com permissão de gerenciamento. Na Caixa de entrada do Instagram, o mesmo perfil pode abrir a fila de comentários pelo atalho junto ao Direct. A fila permite filtrar pelo estado da resposta, apresenta a foto quando fornecida pela integração ou já disponível no contato, usa iniciais nos demais casos e mostra o texto das novas respostas após confirmação do provedor.

## Editor e resultados

As regras exibem ações explícitas de edição e ativação. O editor permite salvar como rascunho ou publicar em uma única operação. Publicar primeiro verifica as etapas e a inscrição da conexão. Se a verificação falhar, a regra salva permanece como estava. Em uma regra ativa, Salvar e pausar grava as alterações e desativa novos disparos.

Resultados concentra os indicadores, os filtros de engajamento e a atividade da automação. O texto das respostas privadas fica na conversa original, que pode ser aberta pela Caixa de entrada.
