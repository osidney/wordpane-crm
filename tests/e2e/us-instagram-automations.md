# Automação de comentários no Instagram

1. Ative **Redes sociais · Automações do Instagram** no catálogo. Em **Configurar conta**, conecte uma conta profissional de teste pela Meta oficial ou pela Zernio e sincronize os comentários.
2. Crie uma automação para um post de teste. Use `eu quero` como frase exata e configure uma primeira mensagem no Direct e uma resposta pública. Selecione um funil e etapa de entrada, e configure `sim` no Direct para avançar para outra etapa.
3. Na prévia, confira que `Eu quero!` dispara e que `eu quero cancelar` fica fora. Salve o rascunho. Confirme que o rascunho não responde e que ativá-lo não processa comentários antigos.
4. Com um perfil de teste, comente a frase correspondente. Verifique a criação do lead, o Direct e a resposta pública depois que o Direct for aceito. Reenvie o webhook de teste e confirme um único envio de cada tipo.
5. Responda no Direct. Confira o histórico da mudança de etapa e a origem da conversa. Se o lead foi movido manualmente para outra etapa, confirme que a régua preserva essa etapa.
6. Simule uma falha de permissão na resposta privada. A ação no funil continua registrada e o comentário público de confirmação não é enviado.
7. Em Comentários, filtre pelo texto e responda manualmente a outro comentário. Confirme em Resultados os totais e a possibilidade de abrir a negociação.

8. Receba uma resposta no Direct que não contenha a palavra-chave da continuação. Em **Resultados**, filtre por **Responderam ao Direct** e confirme que a pessoa e a mensagem aparecem. Confira **Abrir Direct** e a indicação da janela de atendimento. Compare com uma pessoa que recebeu a primeira mensagem sem responder.
9. Confira que as guias **Comentários** e **Resultados** carregam com eventos salvos e com o parâmetro `busca` repetido na URL.
10. Insira **Primeiro nome** no primeiro Direct e **@ do participante** na resposta pública pelo seletor do editor. Adicione uma variável à continuação e confira a prévia nas três opções de dados do perfil. Use um contato de teste sem nome para verificar o uso do @ ou do texto alternativo escolhido.


Com Postgres local migrado, execute `INSTAGRAM_AUTOMATIONS_DATABASE_QA=1 pnpm exec vitest run tests/unit/instagram-automations.test.ts tests/unit/instagram-results.test.ts` para validar os adaptadores com rede simulada e o funil e os resultados no banco.

11. Ative o módulo e confira o atalho no menu principal e a ausência do submenu de Configurações na tela de trabalho. Selecione Instagram na Caixa de entrada e abra **Comentários**. Alterne entre pendentes e respondidos, publique uma resposta de teste e confirme que aparece abaixo do comentário com o status atualizado. Confira uma foto fornecida pela integração e as iniciais quando não houver foto.

## Gestão de publicações

1. Abra Comentários, selecione um Reel na galeria e valide a prévia, o link para Instagram e a atualização dos comentários anteriores. Confirme que a importação não envia mensagens.
2. Responda um comentário, recarregue a página e confira o texto publicado abaixo dele. Simule uma recusa do provedor e confirme que a tela não informa sucesso.
3. Faça dois comentários novos com a mesma palavra-chave usando a mesma conta. A regra padrão envia o Direct uma vez. Libere novo disparo no primeiro comentário, comente novamente e confirme que só o novo comentário dispara. Reenvie o mesmo webhook e verifique que não há novo envio.
4. Exclua um comentário no CRM e confirme que ele desaparece após sucesso do provedor e a execução permanece em Resultados.
5. Configure uma publicação para revisão humana e gere uma sugestão. Confirme que o envio é feito só após clicar em Publicar resposta. Teste IA automática e confirme que respeita a campanha existente, a configuração por mídia e o atendimento humano em andamento no Direct.
6. Abra Stories, confira a mídia ativa e simule uma resposta com identificador da mídia e uma menção genérica. Acesse o Direct pelo módulo e confirme que o evento é registrado apenas uma vez.
7. Repita a navegação em tela estreita e confira que galeria, filtros e editor não exigem rolagem horizontal da página.

## Publicação e revisão visual

1. Abra Automações e confirme as ações Editar, Ativar e Pausar e o estado correspondente.
2. Crie uma regra válida e clique em Publicar automação. Ela deve aparecer ativa e usar a configuração salva. Simule recusa da inscrição e confirme que a regra não é alterada.
3. Abra uma regra ativa, altere e use Salvar e pausar. Reabra, publique as alterações e confirme a volta ao estado ativo.
4. Em Comentários, abra o menu do comentário e verifique ações e confirmação. Confirme que a resposta aparece abaixo do comentário e que a galeria e o menu cabem no celular.
5. Em Resultados, confira os indicadores, a opção para expandir os demais números, o filtro de engajamento e Abrir conversa. Confira que o texto da última resposta privada não aparece no relatório.

## Ações do editor e exclusão

1. Edite uma regra ativa. Confira que Cancelar, Salvar e pausar e Publicar alterações ficam lado a lado no rodapé, inclusive em tela estreita.
2. Em Comentários, clique em Excluir do Instagram. Confira que a confirmação abre separada do menu e que Cancelar mantém o comentário.
3. Simule uma recusa e confira que a confirmação exibe o motivo, permite tentar novamente e preserva o comentário.
4. Simule a resposta `success: true`. Confirme que o comentário some da lista e o histórico da automação permanece disponível.
