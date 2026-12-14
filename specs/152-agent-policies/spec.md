# Políticas dos agentes e testes de atendimento

A versão 1.6.0 estende a Central de agentes da versão 1.5.0. As opções ficam no JSON de cada versão da equipe. Perfis anteriores continuam sem permissões automáticas de escrita. A publicação exige o proprietário e valida a revisão atual. Nenhum recurso é ativado em contas existentes durante a instalação.

## Operação

1. Em Agentes, edite o perfil. Configure apresentação, foto, departamento, objetivo, idioma, tom, modelo e criatividade. A memória reúne mensagens recentes da conversa e resumo anterior quando a leitura está autorizada. A ficha depende de permissão própria.
2. Em Conhecimento, confira o texto extraído antes de aplicar. São cinco fontes por agente, até 30 mil caracteres por fonte e arquivos de até 5 MB. O Docker instala pdftotext e bsdtar. Fora do contêiner instale as duas ferramentas. A importação de PDF cobre até 60 páginas com texto. Não há OCR. A atualização de página HTTPS é manual, sem redirecionamentos. O texto fica no histórico de versões. Evite dados sigilosos e credenciais.
3. Em Disponibilidade, escolha dias, feriados e limite de interações por conversa nas últimas 24 horas. As regras usam o fuso da empresa e o dia local corrente, inclusive depois da meia-noite em turnos noturnos. Em Transferências, arraste ou selecione origem e destino. O encaminhamento para pessoas privilegia quem pode operar a caixa e ler a conversa e tem menos conversas abertas. Sem candidato válido o responsável é preservado.
4. Autorize as ferramentas individualmente. Para canais automáticos, habilite separadamente as ações de escrita. O histórico de permissões pode ser recuperado em versões anteriores. Valide no Laboratório antes de publicar.
5. Em Canais e regras, mantenha em Somente humano qualquer canal sem atendimento por IA. Comece em Observação e passe para Copiloto antes de ativar o envio automático. A pausa do contato, a intervenção humana e as restrições da conta continuam válidas.

## Limites operacionais

- Tarefa e qualificação usam os serviços do CRM. Avanços automáticos dependem do ID de etapa autorizado e das regras do funil. A mudança de etapa não envia a sugestão de texto. Follow-up cria um retorno em revisão. O envio futuro requer aprovação.
- Propostas e descontos automáticos geram rascunhos de uma unidade, com nome exato e único no catálogo, preço cadastrado, desconto fixo configurado, Pix, validade e vencimento em sete dias. A equipe revisa e publica.
- A agenda oferece até três horários e aceita somente um horário oferecido. A cobrança exige WhatsApp, cadastro completo, ferramenta geral de cobrança, oferta autorizada única e teto positivo. O código precisa aparecer sozinho na próxima mensagem em até 15 minutos. O sistema consome a confirmação uma vez e revalida a oferta. Se a operação falhar, confira o histórico antes de repetir.
- Voz usa o provedor e o modo da empresa, com opção de voz e velocidade por perfil. Prévia e simulações com modelo podem consumir créditos. Mensagens com imagem ou documento, quando habilitadas, são analisadas pelo provedor e passam por revisão. O modelo precisa aceitar imagens. A transcrição utiliza os registros de áudio disponíveis.
- A avaliação do Laboratório usa o modelo juiz configurado. O lote roda até cinco casos independentes. O teste contínuo guarda até 16 falas na sessão. Uma nota mínima positiva exige um teste aprovado por perfil ativo antes de publicar com canal automático. O comprovante vale 24 horas na sessão e perde a validade ao mudar o perfil. A avaliação é do perfil, não garante a cobertura de todas as rotas.
- Resultados consideram os últimos 30 dias. Os tokens incluem chamadas de classificação e geração que informaram consumo. As tarifas do perfil em reais por milhão produzem uma estimativa, sem incluir voz ou transcrição. A conversão assistida relaciona ganhos às conversas atendidas. A satisfação usa avaliações posteriores às interações. Uma mesma conversa pode envolver vários agentes.

## Verificação

Os testes agent-team usam PostgreSQL descartável quando AGENT_TEST_DB aponta para o banco local de teste. Serviços externos são simulados. Homologue em conta de teste própria antes de liberar cobranças, agendamentos e mensagens reais.
