# Roteiro oficial dos agentes de IA e do Laboratório

Revisão de 14 de dezembro de 2026 · Estabilização local 1.13.1 · Piloto 1.8.2 · Referência inicial `f07f563f`

Os números abaixo indicam onde cada frente deve ficar completa. Entregas antecipadas mantêm seu histórico. A numeração não muda quando outra frente avança em paralelo. Nenhum marco implica implantação nas contas dos clientes.

| Marco | Escopo e checklist | Implementado | Parcial | Pendente | Homologado |
|---|---|---:|---:|---:|---:|
| 1.7.0 | [Base preservada](fluxos.md) | 6 | 1 | 0 | 0 |
| 1.8.x | [Construtor de fluxos](fluxos.md) | 8 | 0 | 0 | 1 |
| 1.9.0 | [Laboratório e aprendizado](qualidade.md) | 7 | 0 | 0 | 0 |
| 1.10.0 | [Supervisor](qualidade.md) | 6 | 0 | 0 | 0 |
| 1.11.0 | [Inteligência comercial](negocios.md) | 8 | 0 | 0 | 0 |
| 1.12.0 | [Conhecimento](negocios.md) | 8 | 0 | 0 | 0 |
| 1.13.0 | [Custos e retorno](negocios.md) | 6 | 0 | 0 | 0 |
| Total | 51 itens | 49 | 1 | 0 | 1 |

## Ordem de execução

1. **Homologar as versões de 1.9.0 a 1.13.1.** Conferir o [roteiro do Laboratório](qualidade.md) e usar o histórico por bloco para comparar cenários.
2. **Manter a distribuição isolada.** A implantação técnica da 1.8.2 foi conferida em um piloto. A distribuição para clientes continua separada. Antes de ampliar, validar permissões, confirmações e entrega real com canal e contato de teste autorizados. Repetir o [guia de implantação](../../specs/156-agent-actions/spec.md) uma instalação por vez e interromper na primeira falha.
3. **Evoluir por dependência.** LAB-03 a LAB-05 precisam do caminho registrado por FLX-08. LAB-06 e LAB-07 definem a aprovação das sugestões de SUP-02 a SUP-06. A área comercial pode preparar os critérios de classificação em paralelo, mas COM-05 e COM-06 dependem do cancelamento de esperas. Ao desenvolver cada frente, registrar consumo e origem dos dados para CON-07 e CUS-03. Concluir cada marco na ordem da tabela.

## Como manter o roteiro

- **Pendente** indica que falta implementar o comportamento principal.
- **Parcial** indica que já há um recurso utilizável e ainda faltam partes do escopo.
- **Implementado** indica que o comportamento descrito existe localmente. Conferir o critério de aceite antes de promover o item.
- **Homologado** exige evidência da execução em ambiente representativo com data, versão, perfil, canal, cenário e resultado. Um teste com provedor simulado não comprova a integração externa.

A cada mudança, atualizar a linha do ID original, o quadro acima e o registro de validação. O responsável pela integração confere os vínculos entre módulos e revisa os resultados dos agentes. Em interface, validar desktop, celular, teclado, tema claro e escuro e personalização de marca. Em operações, conferir organização, permissão por ferramenta, canal humano, pausa, transferência, duplicidade e reversão. Não incluir dados pessoais, tokens ou mensagens reais nas evidências.

## Registro de validação

| Data | Escopo | Ambiente e resultado | Pendente |
|---|---|---|---|
| 14/12/2026 | Base 1.8.0 | Revisão de código, [fluxos](../../specs/154-agent-flows/spec.md) e [operação](../../specs/153-agent-operations/spec.md) | Registros de homologação por canal e instalação |
| 14/12/2026 | FLX-03 | Local, Chrome em desktop e largura móvel. A exceção após a regra geral gerou aviso e a reordenação eliminou o aviso. Revisão publicada preservada. 13 testes específicos aprovados. | Homologação com as regras do piloto |
| 14/12/2026 | FLX-04 | Protótipo isolado, quatro cenários em largura de 375 e 1280 pixels. | Implementação local conferida na versão 1.8.1 |
| 14/12/2026 | 1.8.1 · FLX-04 a FLX-09 | CRM local em 1440 e 390 px, com simulação. Prioridade alta encaminhou para humano e média para Lia. A espera de 60 min persistiu na reabertura do rascunho. Fila vazia conferida. Testes separados em PostgreSQL cobriram cancelamento concorrente e restauração. | Validar com provedores no piloto, inclusive o vencimento após reiniciar o serviço. |
| 14/12/2026 | 1.8.2 · FLX-07 a FLX-09 | CRM local em 1440 e 390 px. Anexo e remoção de PDF, resposta fixa, reabertura, descarte e fila. Piloto PostgreSQL com migrações, concorrência, retomada em novo processo e mensagens simuladas. | Homologação em instalação externa com canais de teste. |
| 14/12/2026 | FLX-09 · 1.8.2 · `b74c3ea` | Piloto externo 1.3.12 → 1.8.2, versão e commit conferidos pela API pública, migrações 0150–0153, mídia gravável e fila de webhooks vazia. Demais instalações preservadas. Duas instalações descartáveis no servidor testaram atualização sequencial, reinício, reversão e reaplicação com perfil proprietário e WhatsApp simulado. | Teste de entrega em provedor real e distribuição geral fora do piloto. |
| 14/12/2026 | 1.10.0 · SUP-01 a SUP-06 | [Implementação local](../../specs/158-agent-supervisor/spec.md) e testes com PostgreSQL descartável. | Validar qualidade com provedor autorizado e comportamento no piloto. |
| 14/12/2026 | 1.11.0 · COM-01 a COM-08 | [Entrega local](../../specs/159-commercial/spec.md) e piloto PostgreSQL descartável. | Validar com canal de teste autorizado. |
| 14/12/2026 | 1.12.0 · CON-01 a CON-08 | [Implementação local](../../specs/160-knowledge/spec.md) e testes de isolamento. | Conferir citações com modelo real e atualização de páginas externas. |
| 14/12/2026 | 1.13.0 · CUS-01 a CUS-06 | [Implementação local](../../specs/161-agent-finance/spec.md) e piloto descartável. | Conciliar período fechado com provedor e validar alertas no canal autorizado. |
| 14/12/2026 | 1.13.1 · Estabilização | [Reteste local](../../specs/161-agent-finance/spec.md) de preços, fontes, reservas e atribuição. | BAS-07 continua parcial até confirmar cobrança e agenda externas. |

Para gerar o painel local, execute `node scripts/agent-roadmap.mjs /tmp/roteiro-agentes.html` na raiz. O gerador confere os IDs, estados, totais e links do checklist. As tabelas em Markdown são a fonte de referência.
