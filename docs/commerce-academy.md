# Venda de treinamentos

A loja usa os planos de Serviços e contratos. Assim, o gestor da conta revisa e assina o contrato no portal antes de qualquer cobrança. A configuração é restrita a quem administra o CRM e o Financeiro.

1. Habilite Portal do cliente, Cursos e treinamentos e Serviços e contratos. Publique as aulas e prepare um **plano dedicado sem contratos anteriores**. Escolha contratação direta, ativação mediante pagamento e zero dias de teste.
2. No plano, configure preço, vigência, pagamento único ou ciclo recorrente, eventual implantação, obrigações, renovação e, quando aplicável, regra fiscal. O Financeiro mantém a responsabilidade pela emissão das cobranças e notas. Vincular um curso não habilita cobranças automáticas nem ativa a emissão fiscal.
3. Em Cursos e treinamentos, abra a loja. Escolha o plano, marque um ou mais cursos publicados e exiba a oferta. O mesmo contrato dá acesso ao pacote inteiro. A composição fica fixa após a primeira contratação. Para mudar o conteúdo do pacote, use outro plano.
4. Se desejar, defina um cupom por oferta com 4 a 32 letras, números, hífens ou sublinhados, desconto de 1 a 99% e validade opcional no horário de Brasília. O cupom pode ser reutilizado até o vencimento. O novo valor vale para todas as parcelas e é herdado pela proposta de renovação. Não afeta a implantação.
5. Em Identidade da escola, informe o nome, a mensagem, a cor e a URL HTTPS de uma imagem de capa. Use um servidor confiável e autorizado para os alunos.
6. No catálogo de cursos do portal, o gestor escolhe a oferta, informa o cupom e gera o contrato. O valor final aparece antes da assinatura. Uma tentativa repetida com contrato pendente é recusada. Abra Contratos para retomar.
7. Os participantes do cadastro vinculado recebem acesso quando o contrato está ativo, dentro da vigência e com pagamentos de produção confirmados, inclusive implantação quando devida. No portal, a ficha do serviço ativo possui o atalho Acessar treinamentos. O acesso pelo serviço é calculado ao consultar o curso, sem criar matrículas individuais redundantes.
8. A expiração, o cancelamento do contrato ou um estorno da parcela vigente interrompem o acesso por aquela contratação assim que refletidos nos dados do CRM. A reconciliação do Financeiro é periódica. Uma matrícula válida de outra origem continua valendo. Ocultar a vitrine não cancela contratos e não remove a oferta do catálogo de Serviços. Para interromper novas vendas, despublique também o plano.

## Teste local

Com o PostgreSQL descartável de desenvolvimento disponível, execute `ACADEMY_LOCAL_TEST=1 pnpm exec vitest run tests/unit/academy-commerce.test.ts tests/unit/academy-service.test.ts`. Os testes usam tabelas temporárias, sem chamadas de cobrança. A validação com credenciais Asaas e emissão fiscal externa é separada.
