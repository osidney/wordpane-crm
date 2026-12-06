# Campos do formulário no contato

- Na criação ou edição de um webhook, o administrador pode mapear campos do cadastro e campos extras da ficha. Colar um JSON de exemplo sugere o mapeamento para revisão. O exemplo fica no navegador e sua configuração só vale após salvar.
- O CRM guarda campos cadastrais no perfil e respostas extras em Informações do atendimento. Respostas extras com mais de 500 caracteres mostram o início na ficha e o conteúdo recebido no histórico. Um envio em branco não limpa valores anteriores. Um novo envio guarda as respostas no histórico da negociação.
- O CRM vincula por telefone ou e-mail quando a correspondência é única e compatível. Campos existentes são preservados. Se existir negociação ativa, o CRM preserva sua etapa e ações já marcadas. Para um contato novo, usa a etapa de entrada do webhook.
- Envios ambíguos são guardados criptografados e retornam HTTP 202. Um administrador pode selecionar um contato sugerido ou criar outro em Vínculos para revisar. O ID de envio continua impedindo reprocessamento.
