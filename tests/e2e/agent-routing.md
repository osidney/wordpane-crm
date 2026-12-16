# Roteamento da equipe nativa

Use uma instalação descartável com banco vazio, relógio controlado, provedor e WhatsApp simulados e saída de rede bloqueada. Deixe o despacho externo desativado. Habilite o perfil e uma conexão fictícia em Copiloto.

1. Crie Vendas com prioridade 99 e palavra orçamento, e Atendimento com prioridade 101 e regra geral. Deixe as transferências vazias.
2. Envie Olá pelo webhook simulado. Confira um turno pendente de Atendimento e nenhuma entrega. Aprove a resposta no simulador de caixa de entrada.
3. Envie um pedido de orçamento. Confira a troca para Vendas e a referência ao turno anterior. Sem aprovar, envie Sim. A proposta deve ser cancelada e Atendimento deve continuar.
4. Repita e aprove o envio de Vendas. Publique uma revisão sem mudar os perfis. Sim deve manter Vendas sem reaproveitar resumo nem confirmação da edição anterior.
5. Simule pedido de pessoa. Confira pausa, encaminhamento, silêncio e ausência de novo turno antes de reativar.
6. Reinicie com um turno pendente na fila de despacho. Verifique o processamento único mesmo sem URL ou chave externas. Desabilite a equipe e confirme que uma nova mensagem fica apenas na caixa de entrada.
7. No laboratório, compare rejeitar, receber mensagem antes de aprovar e aprovar o envio. Só o envio acrescenta a resposta simulada. Aprovar apenas uma ação mantém o perfil sem acrescentar a resposta.
