# Banco Inter Empresas

1. No simulador local com os dados de demonstração, rode `node --env-file=.env.local-test scripts/local/testar-inter.mjs`. O teste exige a porta 3220 e o modo local. Ele ativa o módulo e mantém uma cobrança fictícia visível para conferência.
2. Confira em tela larga e estreita o acesso por Financeiro, a seleção do contato, a revisão do valor, a simulação, os detalhes e a fatura sem sessão. A fatura de teste não permite pagamentos. Um link alterado e o PDF de simulação devem ser recusados.
3. Rode `INTER_TEST_POSTGRES=1 FISCAL_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/inter*.test.ts tests/unit/fiscal*.test.ts` com Docker. O banco PostgreSQL é descartável e o transporte do Inter é simulado.
4. Em homologação, teste com e sem chave Pix, aguarde a emissão, confira o boleto e o PDF, simule o recebimento no Inter e confira uma única baixa. Repita o aviso de pagamento. Confirme que um valor divergente fica em análise e que o painel de outra empresa não enxerga a cobrança.
5. No emissor nacional em homologação, selecione um pagamento confirmado do Sandbox. Confira o bloqueio com documento divergente e a exigência de revisão com dados corretos. Nunca use certificados ou cobranças de produção nesse roteiro.
