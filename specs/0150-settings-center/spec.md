# Central de configurações

A entrada /settings reúne o andamento da configuração, as contas, as regras e as últimas mudanças. A busca ignora acentos e aceita termos como logo, CNPJ ou expediente. A lista depende dos módulos e das permissões da sessão. Os atalhos continuam usando os serviços originais de canais, funis, IA, equipe, SMTP e integrações.

## Dados e permissões

- A migração 0150 cria preferências por instalação e por usuário, histórico sem valores ou segredos e campos adicionais da negociação. Aplicar antes de iniciar o aplicativo.
- O proprietário edita a apresentação pública de acesso. Restaurar remove o tema do login e mantém a identidade geral. Textos e imagens desse tema são públicos.
- Os avisos são individuais. A matriz afeta os lembretes flutuantes. Sons de mensagens e alertas de espera usam seus próprios controles. O navegador pode limitar áudio e notificações.
- Departamentos organizam pessoas. Grupos de atendimento e permissões continuam na gestão de acesso. A origem personalizada complementa a atribuição original.
- Os valores de campos são criptografados na ficha ou na negociação. Desativar um campo preserva valores já preenchidos.
- O orçamento é uma estimativa por quantidade de operações no mês de Brasília multiplicada pelas tarifas manuais. O aviso é informativo.
- As preferências usam revisão otimista e respondem com 409 em caso de edição concorrente. A auditoria registra gravações da central e operações suportadas da API de configurações. Não inclui dados enviados nos formulários.

## Validação

Verificar no desktop e no celular a busca, os atalhos, o cadastro de empresa e o retorno das preferências após recarregar. Verificar que o login público reflete o tema salvo, que um acesso anônimo não grava configurações e que uma atualização concorrente preserva a primeira gravação. Conferir a versão local em /api/health.
