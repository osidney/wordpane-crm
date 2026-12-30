# Validação

1. Com Docker e postgres:16-alpine, rode `FISCAL_TEST_POSTGRES=1 COMMERCE_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/{fiscal*,national*,sefin*,commerce*}.test.ts`. Para os esquemas opcionais, defina NFSE_XSD_DIR com os XSD v1.01 e instale xmllint. A cópia temporária adapta as âncoras da série à expressão regular do validador.
2. Use o [roteiro de navegação](../../tests/e2e/nfse-nacional.md) com o simulador.
3. Em instalação de homologação separada, valide o A1 real, aceitação da assinatura, regras municipais e retornos oficiais, seguindo o [guia](../../docs/notas-fiscais.md).
