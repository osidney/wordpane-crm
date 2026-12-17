# Verificação do especialista no piloto de voz

Execute `bash scripts/test-agent-calls.sh` com Docker local. O banco é descartável e o provedor é simulado. A migração 0175 mantém tentativas anteriores sem identificação e registra o especialista e a revisão nas novas tentativas.

## Preparação de homologação futura

1. Em uma organização de teste, publique um especialista ativo com permissão de voz, central ligada e dia permitido. A disponibilidade local considera o calendário do perfil e o fuso da organização. A escolha identifica o responsável pelo teste. Instruções, voz e configuração do atendimento telefônico são do agente remoto.
2. O proprietário precisa de uma conexão pós-chamada ativa e uma chave ElevenLabs com acesso de leitura ao agente e ao número e permissão de discagem. A variável CRM_VOICE_PILOT agora recebe quatro campos separados por vírgulas, na ordem UUID do conector, ID da origem Twilio no ElevenLabs, destino de teste E.164, telefone autorizado para transferência humana E.164. Mantenha os três números distintos. A configuração antiga ou vazia desliga a discagem. O simulador local continua bloqueado.
3. Em Configurações → Integrações e IA → Conexões, abra Ligação de teste, selecione o especialista e use Verificar antes de ligar. Essa ação consulta o provedor sem discar. O botão de ligação depende de diagnóstico positivo e das confirmações de equipe e de autorização. Não clique durante validações locais.
4. Verifique falhas de leitura, regra ausente, outro provedor, número divergente e revogação do perfil. Qualquer uma deve impedir a solicitação. A checagem é repetida no momento da tentativa. A configuração reconhecida usa transfer_to_number com uma única regra Twilio por provedor, destino de telefone estático autorizado e sem ramal. Configurações legadas ou não confirmadas ficam bloqueadas.
5. Exclusivamente com autorização de homologação real, verificar a voz, a possibilidade de interrupção pelo interlocutor, a transferência e o procedimento de retorno quando a equipe não atender. Registrar evidência sanitizada e conferir o especialista do último teste após recarregar a página. A API de configuração não comprova disponibilidade humana ou funcionamento ao vivo. A confirmação de retorno é manual.

Referências do ElevenLabs — [agente](https://elevenlabs.io/docs/api-reference/agents/get), [número](https://elevenlabs.io/docs/api-reference/phone-numbers/get) e [transferência](https://elevenlabs.io/docs/eleven-agents/customization/tools/system-tools/transfer-to-human).
