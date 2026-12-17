# Aprendizado supervisionado

1. Em uma instalação local com 0168, executar scripts/local/testar-aprendizado.mjs com o arquivo de ambiente de testes local. O navegador intercepta os dados dos perfis e as comparações. Verificar os tamanhos de 390 e 1440 px, a regressão bloqueada, a repetição bem-sucedida, a preparação do rascunho e o descarte sem publicação.
2. Executar agent-team-postgres.test.ts em AGENT_TEST_DB descartável com as migrações atuais e provedor simulado. Conferir que reprovação também bloqueia a tentativa de revisão manual, que texto ou versão divergentes não são aceitos e que uma aprovação legítima é reversível.
3. Executar learning-lab.test.ts e agent-learning.test.ts para verificar anonimização, revisão explícita, testes de regressão, nota mínima e falha do avaliador.
4. Na homologação com provedor autorizado, revisar uma pergunta sem dados pessoais e o uso de créditos. Confirmar que as respostas simuladas não aparecem na caixa do cliente. Recarregar a fila e verificar a última avaliação. A publicação de uma equipe é uma operação separada.
