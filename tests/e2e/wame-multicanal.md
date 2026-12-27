# Roteiro de homologação da WAME

Execute `WAME_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/wame-*.test.ts` com Docker e `postgres:16-alpine` já disponível. O teste cria um PostgreSQL temporário, aplica as migrações, intercepta o transporte e verifica os quatro canais.

Na instalação de homologação, use o [guia de configuração](../../specs/192-wame-multicanal/quickstart.md). Com perfis de teste sob sua autorização, verifique os seguintes pontos.

- Proprietário configura. Administrador somente leitura acessa o status. Atendente não vê a chave nem a URL. O responsável por outra conexão não recebe mensagens fora da sua permissão.
- Uma instância recém-cadastrada começa sem canais. Uma nova seleção exige confirmação. O cancelamento não altera o servidor. Trocar de instância não reaplica a seleção anterior.
- Envie texto a partir de cada conta de teste. Verifique o estado do canal, a conta indicada na conversa, o contato e o lead, a etiqueta, as permissões e o filtro de resultados. Teste a resposta no mesmo canal. Verifique o webhook repetido, a ordem dos recibos e o reprocessamento após reativar o canal.
- Com o agente em modo humano, confira que não há resposta automática. Habilite o agente somente para uma conexão de teste, confira a resposta e valide a pausa por atendimento humano.
- Desmarcar um canal bloqueia seu tráfego. Desvincular invalida a URL. Um link antigo de configuração não deve selecionar outra instância silenciosamente. Em tela estreita, confira todas as ações sem rolagem horizontal.
