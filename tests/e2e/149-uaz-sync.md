# Sincronização seletiva

Em ambiente isolado use UAZAPI_DATABASE_QA=1 e execute tests/unit/uazapi-integration.test.ts com banco local migrado e provedor simulado.

1. Em Configurações, WhatsApp Uazapi, escolha Seletiva antes de adicionar a conta. Defina a etapa, o responsável e mantenha a IA desligada.
2. Confira que textos privados, fotos, comandos recebidos e envios pela API não aparecem nos contatos, na caixa ou no funil.
3. Envie 🚀🚀 pelo aparelho. Confira o contato, a atribuição, uma única negociação e o alerta. Repita o evento. Só mensagens posteriores devem entrar, sem os comandos.
4. Envie 🔒🔒. Repita o evento de liberação anterior e confira que não reabre. Libere com novo comando e pause pelo painel.
5. Teste outra conexão e o modo de cadastrados com contatos novos e existentes. Confirme que o modo completo mantém o comportamento atual.
