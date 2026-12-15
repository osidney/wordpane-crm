# Custos e retorno · CRM 1.13.1

Em **Agentes → Custos**, proprietários acompanham o consumo do mês no fuso da empresa. A projeção divide a soma dos custos conhecidos pelos dias transcorridos, incluindo hoje, e multiplica pelos dias do mês. A cobertura indica a fração de operações com preço. Uma projeção com cobertura parcial pode subestimar o total.

## Limites e alertas

Defina o orçamento mensal da empresa, de cada conta conectada e a reserva em reais para operações sem estimativa. O limite individual vem do perfil publicado do agente. Um limite zero fica desativado. Se um limite aplicável estiver ativo e a chamada paga não tiver estimativa nem reserva padrão, o sistema bloqueia a chamada. Antes de ativar os limites, defina uma reserva compatível com o consumo esperado de voz e transcrição.

A reserva é serializada por empresa no PostgreSQL. O consumo confirmado substitui a estimativa. O preço final pode superar a reserva se a resposta for maior que o previsto. Operações com custo desconhecido conservam a estimativa até conciliação. Se o processo parar antes do registro final, a reserva continua comprometida. Após uma hora, o proprietário pode conferir o extrato do provedor e conciliar a reserva manualmente. Informe zero somente quando tiver confirmado que não houve cobrança. A conciliação não repete a chamada. O limite controla a admissão de novas chamadas e não garante teto na fatura do provedor.

Selecione os proprietários e as faixas de aviso. O CRM registra um alerta por escopo, faixa e mês, com dispensa por pessoa. A verificação periódica considera custos e reservas. Cada destinatário pode ajustar a exibição em Configurações. Sem destinatário, os alertas ficam desativados.

## Retorno e extrato

O relatório atribui o ganho ao último envio do agente nos 30 dias anteriores ao fechamento. Resultados e Custos usam a mesma atribuição antes de aplicar filtros. Compare o mesmo período e os mesmos canais. A migração 0164 usa a última atualização como aproximação apenas para envios antigos. O valor é o da negociação ganha em reais, sujeito a edições posteriores. O retorno estimado compara esse valor com o custo conhecido de IA do período. Não representa lucro contábil nem pagamento recebido. O percentual fica indisponível com custos pendentes, custo zero ou ganhos sem valor válido em reais.

No extrato, confira execução, provedor, modelo, tokens e valor. Operações de sistema podem ficar sem agente ou conta identificada. A indexação local e o OCR local têm custo externo zero. Os custos com tarifas por token são estimativas. Valores de chamadas finalizadas sem preço podem ser conciliados uma vez com o valor em reais informado pelo proprietário. O registro guarda responsável e horário. O CSV inclui todo o período filtrado. O histórico anterior usa os valores dos atendimentos disponíveis e não permite conciliação retroativa.

## Verificação

As migrações 0162 e 0163 criam registros de consumo, configurações e avisos. O piloto descartável em scripts/agent-pilot.mjs testa concorrência, isolamento de empresas, alertas e cálculos. A homologação externa requer comparar um mês fechado com o extrato do provedor, incluindo arredondamentos e tentativas sem preço.
