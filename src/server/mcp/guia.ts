/**
 * 069 — La guía «configurar WordPane»: cómo configura Claude, BIEN, el
 * agente de un negocio con las herramientas del MCP, y cómo lo revisa y lo
 * mejora en el día a día. Trae un ejemplo real, sin datos privados.
 *
 * Una sola fuente: el servidor MCP la ofrece como prompt (`prompts/get
 * configurar_wordpane`, para cualquier cliente) y el plugin de Claude Code la
 * trae como skill en `plugin/wordpanecrm/skills/configurar-wordpanecrm/SKILL.md`.
 * `tests/unit/mcp.test.ts` exige que los dos textos sean el mismo.
 *
 * Puerto de la guía de WordPane Cloud: en la raíz no hay historial de
 * versiones ni recordatorios, y el agente (Nea u otro) se conecta en el
 * despliegue, no con una herramienta.
 */
export const GUIA_CONFIGURAR = `# Configurar o agente da WordPane

Use \`whoami\` para identificar a empresa e conferir as permissões da conexão. Consulte \`get_setup_status\` para verificar o que falta. Ao orientar o responsável, compartilhe os links retornados pela ferramenta para a instalação e o provedor corretos.

## Conhecer a operação

Pergunte qual é o objetivo do atendimento, quem são os clientes, quais canais usam e quando a equipe precisa assumir uma conversa. Para agendamentos, confirme os serviços, a duração, a antecedência, os horários e o fuso da empresa. Para vendas, confirme preços, formas de pagamento, entrega e critérios para avançar uma oferta. Registre como o agente deve lidar com reclamações, dúvidas sem resposta e pedidos para falar com uma pessoa.

Consulte a configuração e o conhecimento existentes com \`get_agent_config\` e \`list_knowledge\`. Mostre ao responsável as alterações importantes antes de substituir conteúdo. Os fatos sobre serviços, preços e políticas pertencem à base de conhecimento. As instruções definem o trabalho do agente. Peça os dados que faltarem e use somente informações confirmadas.

## Configurar o atendimento

- Escolha nome, saudação e tom de voz que combinem com a equipe. Informe como identificar a necessidade do cliente, responder, registrar os dados na ficha e encaminhar a conversa.
- Se usar uma função predefinida, explique que \`load_role\` substitui as instruções, as ferramentas e as regras de encaminhamento. Aguarde a confirmação antes de aplicá-la.
- Cadastre perguntas frequentes e blocos de conhecimento. Verifique o tamanho da base e elimine duplicações antes de inserir novos textos.
- Em Configurações → IA, o responsável informa a chave e o modelo do provedor. Indique o link fornecido pelo CRM. Só use \`save_ai_key\` se o responsável fornecer a chave e solicitar que seja salva. Não reproduza a chave na resposta.
- Em Configurações → Agenda, ajuste a disponibilidade e o acesso à reunião. Confira o resultado com \`check_availability\`, incluindo um dia fechado. Configure as etapas do funil de vendas e respostas rápidas conforme a rotina da equipe.

## Testar e ativar

Confira qual agente está conectado e se ele responde. A conexão do agente externo é configurada na implantação. Use os links de \`get_setup_status\` para resolver pendências.

Antes da ativação e após mudanças importantes, use \`simulate_conversation\` com as instruções de \`probar_agente\`. Avise que os testes usam créditos da empresa. Mostre as respostas e as ações registradas, explique o que precisa de ajuste e repita os cenários afetados. Ative o agente somente após o responsável aprovar o atendimento a clientes reais.

## Exemplo de campanha

Para uma campanha de instalação de ar-condicionado, confirme com a empresa a região atendida, os preços e a disponibilidade. Teste alguém que pergunta o preço, outro cliente fora da região e uma pessoa que quer agendar. Observe se o agente consulta a agenda, oferece um horário válido e encaminha dúvidas técnicas à equipe.

## Acompanhar o atendimento

Consulte conversas e movimentações de ofertas para identificar perguntas frequentes, esperas e encaminhamentos. Apresente exemplos preservando os dados pessoais dos clientes. Sugira mudanças específicas, aplique as aprovadas e teste novamente. Para escrever a um cliente, a equipe usa a caixa de entrada do CRM.
`;
