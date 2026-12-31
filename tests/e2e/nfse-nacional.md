# NFS-e Nacional em ambiente de demonstração

Use o CRM local em http://127.0.0.1:3220 com `WORDPANE_LOCAL_SIMULATOR=1`, uma organização de teste e o módulo **Notas fiscais de serviço** ativo. O usuário precisa ser proprietário. Use apenas dados fictícios.

## Verificação automática da interface

Execute `node --env-file=<arquivo-local-de-teste> scripts/e2e-nfse-nacional.mjs` com `LOCAL_ADMIN_EMAIL` e `LOCAL_ADMIN_PASSWORD` da conta de teste. Defina `QA_BROWSER` para selecionar outro canal do Playwright. O padrão é Chrome.

O teste abre o histórico e a configuração em duas larguras, verifica o modo de demonstração e troca o emissor selecionado sem salvar. Confere o código IBGE de Porto Alegre, a mudança de regime, o modo supervisionado e a ausência de upload de A1 ou de produção. A sessão usa apenas o servidor local. O navegador bloqueia gravações após o login.

## Verificação manual em uma organização descartável

1. Em **Financeiro → Notas fiscais → Mais → Configuração fiscal**, selecione **Emissor Nacional** e preencha o CNPJ de teste `11222333000181`. Selecione **Porto Alegre - RS** e verifique o código `4314902`. Escolha **Simples Nacional**. Informe os dados de serviço e a série de teste. Selecione **MEI** e confirme que a alíquota e o código municipal desaparecem.
2. Confira o aviso de demonstração, salve em homologação e volte à listagem. Em **Nova nota**, crie um rascunho com cliente de teste que tenha ficha de faturamento completa. Informe a competência de hoje e o valor de R$ 10,00. Verifique que o formulário impede datas futuras.
3. Abra a nota e confira o cliente, valor, série e competência. Use **Conferir dados locais**. Confira que as opções de emissão real, cancelamento, substituição e consulta externa estão ausentes.
4. Volte ao histórico, use **Para revisar**, pesquise o cliente e exporte o CSV. Confira que o arquivo corresponde ao ambiente e aos filtros.
5. Repita a navegação em tema escuro e em 320 px. Com um perfil sem autorização financeira, confirme que o endereço direto não mostra as notas.

Essa verificação não autoriza documentos, não testa um certificado real e não substitui a homologação no Emissor Nacional.

## Banco Inter e NFS-e

Com Docker disponível e a imagem local `postgres:16-alpine`, execute
`FISCAL_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/fiscal-postgres.test.ts tests/unit/fiscal-workspace.test.ts tests/unit/fiscal-actions.test.ts`.
O banco descartável usa cobranças fictícias e um emissor simulado.

- Em **Notas fiscais → Nova nota**, só aceite a cobrança paga da mesma empresa e do mesmo ambiente do Emissor Nacional. Uma cobrança simulada no CRM não pode ser usada.
- Pelo detalhe do pagamento, abra **Preparar NFS-e**. Confira o tomador, o valor e a descrição, informe a data da prestação e clique em **Criar para revisão**.
- Uma segunda abertura deve levar à nota existente. A ficha de faturamento deve corresponder ao documento do pagador na criação e na emissão. A baixa do Inter não deve transmitir a nota sem confirmação.
- No detalhe da NFS-e, verifique o retorno pela opção **Ver no Banco Inter**. O vínculo não deve aparecer como ação se o módulo for desativado.
