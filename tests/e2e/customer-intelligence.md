# Memória comercial, qualidade e retenção

Validar somente em instância local com dados sintéticos, sem conectar provedores. Não usar contatos reais. As leituras locais não exigem geração por IA.

1. Com uma conta proprietária, abrir `/inteligencia?area=clientes&q=Teste`. Conferir a busca, abrir um nome longo e voltar. A busca deve continuar preenchida. Repetir em 320, 390 e 1280 px. Em Contatos, abrir o mesmo cadastro e expandir **CRM → Memória comercial e retenção**.
2. Em uma conversa fictícia individual fora do Laboratório, usar uma entrada como “Prefiro WhatsApp à tarde, mas achei caro”. Conferir canal, horário e objeção com data e origem. Uma transcrição visível tem confiança baixa. Um envio pendente, falho ou revogado não serve de promessa. Para a saída enviada “Vou te enviar amanhã”, conferir exercício e link da conversa. Nenhum sinal modifica a memória aprovada.
3. Abrir **Revisar e corrigir memória** em duas janelas. Aprovar em uma e tentar salvar uma versão antiga na outra. A segunda deve indicar conflito. Reabrir o atendimento e conferir a anotação. Apagar com confirmação e verificar que o histórico de mensagens permanece.
4. Comparar contato sem histórico, mensagem de cancelamento e cliente com contrato ativo que pede ampliação. Abrir as evidências de risco. Uma recusa ou risco pendente deve suprimir a sugestão de expansão. A criação de tarefa deve abrir o formulário preenchido sem gravar automaticamente.
5. Conferir que uma conta sem papel de proprietário não recebe dados de `GET /api/intelligence/customer`. Contatos de outra empresa, arquivados, grupos e contatos com conversas de teste ou confidenciais ficam fora da consulta. Verificar que nenhuma URL de fatura, segredo de conexão ou transcrição oculta é retornada.
