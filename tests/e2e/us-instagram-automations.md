# Automação de comentários no Instagram

1. Ative **Automações de Instagram** no catálogo. Em **Configurar conta**, conecte uma conta profissional de teste pela Meta oficial ou pela Zernio e sincronize os comentários.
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
