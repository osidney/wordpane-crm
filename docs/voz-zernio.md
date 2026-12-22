# Telefonia Zernio e ElevenLabs

A Central de ligações é reservada ao proprietário. O simulador local apresenta uma conversa fictícia com resumo, objeção, próxima ação e transcrição. Simular não disca, não salva e não conecta provedores.

## Ligações recebidas

1. Prepare a linha com a Zernio, confira disponibilidade, verificação, custos e permissões. Use uma chave restrita à empresa, com acesso de telefonia, já salva pela integração Zernio no CRM.
2. Importe o número em formato internacional com o sinal de mais no ElevenLabs, habilite o recebimento SIP e atribua o agente. Configure a chave de voz no CRM. Em Configurações → Integrações e IA, cadastre o ID do agente, instale o webhook pós-chamada no ElevenLabs e salve o segredo de assinatura exclusivo da conexão.
3. Confira os avisos de atendimento por IA, gravação, consentimento e retenção nas duas plataformas. Sem autorização explícita no servidor, a tela é de consulta. Para permitir ativação manual, configure `CRM_ZERNIO_VOICE=1` no serviço.
4. Selecione a chave e consulte as linhas. Escolha um agente ativo e revise o número e o tipo de chamada antes de confirmar. A consulta revalida a linha na Zernio e verifica o agente associado no ElevenLabs. A ativação encaminha chamadas recebidas para o endereço SIP do número via TLS. A confirmação por releitura indica a configuração da rota. Teste o áudio e o retorno humano separadamente.
5. A central não substitui uma rota ativa. Para alterar o destino, interromper o recebimento ou voltar à configuração anterior, use o painel do provedor. Desligar a variável no CRM bloqueia novas ativações e não remove uma rota externa.

Contempla linhas telefônicas ativas sem tronco e números próprios de WhatsApp Business já conectados que a Zernio retorna em `connected` com número internacional. No WhatsApp, o fluxo solicita chamadas recebidas com gravação desligada e preserva o atendimento por mensagens. A elegibilidade depende do provedor. Compra, portabilidade e conexão inicial são feitas no provedor.

## Discagem de teste

Para saída telefônica via Zernio, prepare um tronco SIP e importe a configuração no ElevenLabs. A opção de encaminhamento simples acima só recebe chamadas. Não altere um número em uso sem planejar o impacto no atendimento.

- Configure `CRM_VOICE_PILOT=UUID_DA_CONEXAO,ID_DA_LINHA_ELEVENLABS,+DESTINO_TESTE,+TRANSFERENCIA` no serviço. Os telefones usam DDI, sem espaços. O UUID está na URL do webhook. Destino e transferência devem ser diferentes.
- Adicione `CRM_VOICE_PILOT_SIP_ORIGIN=+ORIGEM` para exigir a linha SIP com esse número. Sem essa variável, permanece o fluxo Twilio existente. Não há discagem de saída via WhatsApp nesta opção.
- No ElevenLabs confira as políticas de gravação e configure uma única transferência SIP para o telefone humano autorizado. As instruções devem conter o nome, a função e o texto publicados no CRM, separados por quebras de linha. Selecione na central o agente conectado e um especialista da versão publicada, disponível e com permissão de voz.
- Confira o diagnóstico, a disponibilidade da equipe e a autorização de contato antes de solicitar a chamada. O servidor repete o diagnóstico e reserva uma tentativa por conexão em cinco minutos. Em caso de resposta incerta, confira o provedor antes de repetir.

## Histórico

O webhook assinado do ElevenLabs envia a transcrição e os dados coletados. Configure os campos interesse, objecoes, pontos_de_atencao, proxima_acao e transferencia para receber os destaques. O CRM vincula a uma conversa individual de WhatsApp apenas se houver uma única correspondência de número. Ligações sem vínculo permanecem no histórico da empresa. O acesso a conversas vinculadas respeita as permissões. A tentativa de transferência sem confirmação pode gerar tarefa de revisão quando vinculada e com o módulo Tarefas ativo.

[Rotas de voz na Zernio](https://docs.zernio.com/platforms/voice/integrations/elevenlabs) · [WhatsApp Business Calling](https://docs.zernio.com/platforms/whatsapp/calling) · [Discagem SIP do ElevenLabs](https://elevenlabs.io/docs/api-reference/sip-trunk/outbound-call/)
