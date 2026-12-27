# Convite de equipe por link

Use exclusivamente o simulador Docker em `http://127.0.0.1:3220`, com a migração de convites instalada e a conta proprietária local configurada. Execute na raiz do CRM.

```sh
node --env-file=.env.local-test scripts/local/testar-convite-equipe.mjs
```

O roteiro usa duas sessões HTTP, uma para o proprietário e outra para o membro convidado. Não depende de SMTP nem envia mensagens. Evite rodar junto com outros testes de login para respeitar o limite de tentativas da instalação.

1. Confirme que o e-mail do proprietário está protegido e que um convite novo gera um link pessoal. A lista de pendências deve mostrar nome, e-mail e prazo sem revelar o segredo.
2. Consulte a prévia sem sessão. Confira o nome da empresa e os dados preenchidos. Reemita o convite e verifique que o primeiro link foi invalidado.
3. Altere o nome e o e-mail, defina uma senha e conclua o cadastro. Apenas o novo endereço deve constar como membro. O mesmo link deve recusar um segundo cadastro.
4. Entre com o novo endereço e a senha escolhida. Confirme que o membro não pode listar, emitir ou revogar convites.
5. Emita outro convite e tente usar o endereço já cadastrado. O cadastro deve ser recusado. Revogue o convite como proprietário e confirme que tanto a prévia quanto a criação de conta ficam indisponíveis.

Ao finalizar, o roteiro encerra suas sessões, remove em transação apenas os dados de teste da organização identificados pelos endereços aleatórios desta execução e confere a limpeza.

Para a revisão visual, em **Configurações → Equipe**, gere um link para um endereço de teste e copie para uma janela privada. Confira se o nome e o e-mail são editáveis, se é possível mostrar ou ocultar a senha e se os estados de confirmação, expiração e revogação são claros. Use apenas dados fictícios e mantenha o link privado.
