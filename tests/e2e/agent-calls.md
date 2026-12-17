# Ligações com IA

Conector opcional de pós-chamada. Use uma organização de teste. Não use números, segredos ou dados reais. O CRM não disca e não armazena áudio.

## Teste automatizado local

Rode `pnpm exec vitest run tests/unit/agent-calls.test.ts` para validar assinatura, contrato e mensagens. Para incluir o ensaio de integração com PostgreSQL 16 descartável, use `bash scripts/test-agent-calls.sh`. O teste usa tabelas temporárias, verifica duplicatas, escopo e confidencialidade e encerra o contêiner. Nenhum acesso ao ElevenLabs é necessário.

## Roteiro da interface

1. Como proprietário, em Configurações → Integrações e IA → Conexões, localize Ligações com IA. Cadastre um agente de teste e confirme que a URL recém-gerada está desativada. Outro usuário não deve conseguir alterar a configuração.
2. No ambiente de simulação use o segredo local exclusivo da URL para ativar. Confira se ele não aparece no retorno ao recarregar. Confirme que a origem externa é recusada em alterações.
3. Simule um evento post_call_transcription assinado com o ID do agente e o número internacional de uma única conversa WhatsApp de teste (registro local comum, fora do Laboratório). Confirme o resumo, as falas com horários e os campos de texto interesse, objecoes, pontos_de_atencao e proxima_acao em Caixa de entrada → Detalhes → Integrações. Sem análise recebida, confira o estado de resumo indisponível. Verifique a paginação após onze chamadas distintas.
4. Verifique que um usuário sem acesso à conversa não recebe o histórico. Remova o telefone no evento ou simule o mesmo número em duas contas. A ligação, com novo ID, deve ficar apenas na lista sem vínculo do proprietário.
5. Desative a conexão. Novos eventos devem ser recusados e registros anteriores preservados. A remoção apaga o segredo e conserva o histórico.

## Limites

Corpo até 2 MiB e até 5 mil falas. O vínculo é feito no recebimento pelo número externo em metadata.phone_call.external_number, sem inferir números citados na conversa. Os destaques dependem da coleta de dados na análise do provedor. A configuração da telefonia, voz e política de retenção do provedor é externa. A remoção de uma conversa do banco exclui suas ligações vinculadas. Não há prazo automático de expiração no CRM.
