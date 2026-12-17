# Biblioteca e equipes

Execute `node scripts/local/testar-biblioteca.mjs .env.local-test` com o CRM local compilado em 127.0.0.1:3220, Docker Compose local e Chrome. Defina CATALOG_SCREENSHOTS com uma pasta existente para capturas. O roteiro cria uma organização de teste, grava uma versão isolada com a central desligada e remove os registros no final.

- Verifique criação em branco, filtro financeiro, busca sem acentos, resultado vazio e 20 retratos distintos.
- Confira perfil, exemplo e prazos da Clara, remova e restaure a foto e confira sete cenários.
- Abra uma das seis equipes e confira o fluxo antes de adicionar ao rascunho. A revisão não grava configurações.
- Grave apenas no ambiente fictício. Reabra e confirme seis agentes, regras exclusivas de teste, transferências, nenhum envio e ações automáticas desligadas.
- Valide largura de 390 px e 1440 px, navegação da revisão e cancelamento.

Os testes unitários cobrem permissões, limites, ordenação de regras, transferências, custos e avaliação simulada. A verificação de roteamento real exige um canal de homologação autorizado.
