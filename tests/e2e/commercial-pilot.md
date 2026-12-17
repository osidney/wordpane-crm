# Ensaio local de prospecção e voz

1. No ambiente de desenvolvimento com simulador, rode o script scripts/local/testar-piloto-voz.mjs com o caminho do arquivo de ambiente do Compose local como primeiro argumento. O script cria e remove uma organização fictícia. Confirme a recepção de webhook assinado e a ausência do botão de discagem real. Verifique o título e a descrição editáveis na tarefa vinculada, sem salvar. Revise as três etapas do plano em desktop e depois da recarga no celular.
2. Na mesma ficha com dados sintéticos, abra a cadência em duas abas. Salve uma alteração na primeira e confirme o conflito na segunda. Teste também datas iguais, permissão revogada e responsável inválido. Nenhuma ação pode gerar contato externo.
3. Em busca de empresas com especialista, compare o orçamento antes e depois de selecionar enriquecimento por sites. Verifique a renovação do aceite. Nos testes de fila use apenas Apify e IA simulados. Verifique retorno sem site, erro de coleta, vínculo de domínio e preservação da revisão.
4. Execute bash scripts/test-agent-calls.sh para testar assinatura, isolamento, número de destino, repetição, intervalo, recusa, timeout e recebimento do evento em PostgreSQL descartável com rede de telefonia simulada. Não use credenciais reais.
5. Para o piloto futuro, registre a aprovação do destinatário de teste e dos custos primeiro. Confira no provedor a configuração de voz, avisos, transferência e retenção. Após uma chamada autorizada, confira a chegada do resumo e a tarefa sugerida. Ao final, desabilite o piloto.

## Fila comercial e indicadores na 1.29.0

O roteiro de navegador também deve mostrar a mesma empresa em Cadências no celular e desktop. Pular WhatsApp e concluir e-mail pela fila não cria tentativa. Revisar a etapa manual de ligação exige consentimento. Fechar sem confirmar, simular recebimento vinculado e verificar Interrompidas e Resultados. O procedimento automatizado não deve tocar no discador.

Para validar bancos descartáveis, aplicar as migrações até 0175. Rodar prospect-cadence.test.ts e prospect-cadence-queue.test.ts no banco local qa_prospect_cadence e os testes de execução assistida conforme o nome de banco isolado exigido em assist-cadence.test.ts. Não usar banco de clientes.
