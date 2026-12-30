# Importar assinaturas existentes

Utilize o simulador local com perfil proprietário de teste. Execute `node --env-file=<arquivo-local-de-teste> scripts/e2e-asaas-import.mjs`. O roteiro exige o CRM local na porta 3220, consulta o endpoint real do simulador, valida rejeição de um lote vazio e intercepta a confirmação no navegador. O arquivo de cenário usa `LOCAL_ADMIN_EMAIL` e `LOCAL_ADMIN_PASSWORD`. Configure `QA_OUTPUT` para guardar capturas em uma pasta local existente.

1. Abra Financeiro e acesse Assinaturas. Teste erro e repetição da consulta, 19 serviços simulados, duas pendências e um já acompanhado.
2. Localize uma fatura conhecida, confira o número e limpe a busca. Resolva uma pendência manualmente e a outra sem contato.
3. Confira 18 vínculos, confirme e verifique relatório, histórico e retorno ao painel em 1450 e 390 pixels.
4. Para provar a persistência, use um PostgreSQL 16 temporário migrado, restrito ao computador e com banco `qa_asaas_import`. Defina as variáveis locais do CRM e `ASAAS=on`, depois rode `node_modules/.bin/tsx tests/integration/asaas-import.ts`. O teste intercepta a API do Asaas, verifica duas confirmações simultâneas, alteração de condições, vínculo em outra conta, histórico, webhook, receita e extrato. Não utilize credenciais reais.
