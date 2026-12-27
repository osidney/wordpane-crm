# Configurar uma instância WAME

1. A partir da versão 5.5.2, a configuração da WAME fica disponível por padrão para administradores autorizados. Para receber mensagens, use uma URL pública HTTPS em `APP_BASE_URL`. Em instalações anteriores que ainda definem `WAME_ENABLED=false`, altere o valor para `true` e recrie o serviço. O diagnóstico opcional `WAME_DIAGNOSTIC_ENABLED` é independente.
2. Autorize os perfis no [painel WAME](https://dash.wame.api.br/). Para Telegram, cadastre o token do bot somente no provedor. Para WhatsApp, use a modalidade oficial. Sempre use uma instância de teste para a primeira validação.
3. No CRM, acesse **Configurações → Canais → WAME**, informe um nome que identifique a operação e a chave dessa instância e clique em **Verificar e salvar**. A chave não deve ser usada como nome. O CRM inicia com os canais desmarcados.
4. Clique em **Revelar URL**. Cadastre a URL privada na instância correta no provedor, no formato compatível com Meta para mensagens e status. Preserve os outros webhooks. Trate o endereço como segredo e oculte o caminho nos logs de acesso. O endereço local do simulador não recebe chamadas da internet.
5. Marque somente os canais autorizados, confira **Revisar alterações** e confirme. Verifique as permissões em **Acesso às conexões**, as regras de automação, o atendimento por IA e os responsáveis antes de iniciar. Evite deixar uma mesma conta recebendo por dois provedores. Eles podem informar identificadores diferentes para a mesma mensagem.
6. Envie uma mensagem de teste de outra conta para cada canal autorizado. Use **Atualizar status** e procure **Recebimento confirmado**. Confira a conversa, o contato, o card no funil, as permissões e a resposta de texto. **Atualizar diagnóstico** consulta o provedor. O diagnóstico sozinho não comprova entrega.

## Desativação e remoção

Desmarque um canal e confirme para interromper o processamento e apagar a confirmação desse canal. Ao ativar novamente, teste com outra mensagem. **Desvincular instância** descarta o segredo e a URL no CRM, sem cancelar a assinatura do provedor. Remova também a URL antiga na WAME. Ao cadastrar a mesma chave na mesma empresa, o CRM reaproveita o histórico e as permissões, exige novo webhook e mantém todos os canais desativados.

Para interromper o conector por instalação, defina `WAME_ENABLED=false` e recrie o serviço. O histórico permanece. Restaure a imagem anterior se necessário e preserve o banco para não perder atendimentos.
