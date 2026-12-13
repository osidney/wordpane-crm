# Implementação

A migração 0147 amplia form_hook com rascunho, publicação, revisão e visualizações. form_answer registra respostas criptografadas e vínculos com negociações. A página pública /f/[id] permite incorporação. A gravação em /api/f/[id] valida a publicação e os campos no servidor. O editor usa /api/settings/forms/studio com sessão e permissão de configuração. Uma revisão divergente impede sobrescrever alterações concorrentes.
