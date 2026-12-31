# Marketing no simulador

Consulte [o guia de Marketing](../../docs/marketing.md) para os comandos e pré-requisitos. O roteiro automático é scripts/local/testar-marketing.mjs. Use apenas uma instância local isolada sem contas reais.

1. Abra o módulo sem dados e confira a indicação de conexões. As rotas OAuth diretas devem retornar ao painel com aviso do simulador.
2. Use as nove contas temporárias e abra todas as seções e a ficha de campanha nas larguras de 1280, 390 e 320. Abra Conectar conta e confira as alternativas Zernio e direta. Feche sem inserir chave.
3. Em Tráfego do site e SEO, consulte a demonstração e confirme a análise. Confira a sinalização de simulação. Revise o CSV de conversões antes de baixar.
4. Filtre X Ads pelo identificador alfanumérico. O filtro deve persistir e retirar a campanha Google. Volte à visão geral e mude para sete dias.
5. Autorize uma análise local e confirme uma tarefa. Confira que há uma única tarefa. Gere um PDF, teste a leitura privada, abra um link anônimo autorizado e revogue o acesso.
6. Com contas atualizadas, confira que Meu Dia não mostra o resumo de ontem nem avisos técnicos. Confira a origem do contato. Ao sair, verifique a remoção de contas fictícias, lead, contato, tarefa e relatório.
7. Execute os testes de falha de permissão, troca de conta, confirmação expirada, divergência de campanha e retorno parcial da API em testes/unit/marketing-*.test.ts. Não habilite a gestão em uma conta real para esses testes.
8. Confira os seis grupos em uma linha no desktop e as 15 seções em um painel rolável no celular. Feche com Escape e confira a devolução do foco. Simule uma publicação no LinkedIn, consulte comentários, menções e avaliações e simule uma ligação. Em Conversões, informe a referência da autorização e confirme que o botão permanece bloqueado até marcar o consentimento. Simule o envio e verifique o recibo depois de trocar de seção.
9. Valide os atalhos na Caixa de entrada e em Configurações. Verifique que os rascunhos e comprovantes de teste foram removidos.

### Prioridades de Marketing no Meu Dia

No simulador com o módulo ativo e sem contas cadastradas, execute `node --env-file=.env.local-test scripts/local/testar-espaco-marketing.mjs`. Valide que uma conta recém-sincronizada sem dados, mesmo em outro fuso, não gera pendência. Com falha de sincronização, confira uma única linha em **Prioridades**, a contagem em **Ver todos** e o destino em **Contas**. Verifique também o aviso de atraso superior a 24 horas, a remoção após atualização, a ausência do aviso nas visões de 7 e 30 dias e a largura em celulares.

### Navegação de Redes sociais

No simulador local, executar `scripts/local/testar-central-social.mjs` em 1440, 390 e 320 px. Nas 12 seções, inclusive as de Mais, verificar título fixo Redes sociais, menu na mesma posição dentro da área principal e título e descrição da seção abaixo. Ao sair do Estúdio com legenda preenchida para Automações, cancelar o descarte deve manter a legenda. Não publicar.
