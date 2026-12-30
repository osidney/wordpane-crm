# Dados

A tabela `crm_platform_branding` tem uma única linha por instalação. O registro inicial tem revisão zero, sem identidade, vínculo ou arquivos. A linha armazena a referência da instalação, revisão monotônica, resumo do conteúdo normalizado e a identidade visual. Logotipo e ícone ficam em colunas binárias separadas e são lidos apenas quando necessários.

O CRM mantém `organization.metadata`, os arquivos locais e as preferências de login independentes. A identidade gerenciada tem precedência e incorpora a moeda local. A liberação limpa os campos visuais gerenciados e mantém a referência da instalação e a revisão. A marca não é inferida pelo domínio, plano ou nome da empresa.
