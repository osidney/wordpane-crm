# Operações setoriais em ambiente isolado

Execute tests/unit/business-operation-postgres.test.ts com BUSINESS_TEST_DB apontando exclusivamente para um banco descartável em 127.0.0.1, com nome qa_crm_business e esquema atualizado. O teste cria dados sintéticos, simula sessão e sugestão e usa os serviços do CRM para operar os nove módulos. Verifica bloqueio de repetição concorrente, mudança de organização, confirmação ausente, token inválido, remoção do módulo, dados inválidos e ausência de mensagens.

Para revisão visual, habilite a consulta e a operação de um módulo de teste no rascunho de uma equipe local em Copiloto. Verifique que desmarcar consulta remove a permissão de operação. Abra uma sugestão pendente com registro elegível. Verifique nome, situação, data e horário, revisão e cancelamento. Ao confirmar, confira o registro no módulo e aguarde a atualização da conversa. Uma nova mensagem antes da confirmação deve impedir o uso da sugestão anterior.
