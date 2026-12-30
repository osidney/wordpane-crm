# Plano de implementação e implantação

## Organização

- As telas em `src/components/email-marketing` compartilham a navegação do módulo, diálogos do CRM e o acesso aos contatos existentes. A validação de blocos, filtros, testes e jornadas fica em `src/lib/email-marketing`.
- Os serviços em `src/server/email-marketing` separam acesso, público, SMTP, fila, processamento, automações e relatórios. As rotas autenticadas usam a organização da sessão. Os pontos públicos de integração têm identificadores próprios.
- O PostgreSQL mantém o estado das campanhas e das jornadas. A inicialização em `src/instrumentation.ts` ativa o processamento no servidor da aplicação. O SMTP pode ser compartilhado com o CRM ou exclusivo da empresa. Não há serviço comercial de disparos obrigatório.

## Implantação

1. Preparar cópia restaurável do banco e preservar os segredos, a mídia e a origem pública da instalação. Validar em réplica descartável com transporte de e-mail simulado.
2. Aplicar em ordem as migrações 0251 a 0253 e atualizar a aplicação compatível. A última migração observa novas aplicações de etiqueta. Nenhum cadastro recebe autorização por migração.
3. Com os envios desabilitados, conferir a interface, a negação de acesso, a configuração SMTP, a consulta de domínio e os modelos. Validar depois, em ambiente isolado, a fila e as integrações conforme o [roteiro de testes](../../tests/e2e/email-marketing.md).
4. Para ativação real, conferir cotas do provedor, endereço de resposta, autenticação do domínio e acesso aos links públicos. Habilitar por empresa após aprovação da equipe e acompanhar um piloto com destinatários autorizados.

## Interrupção e recuperação

Desabilitar os envios da empresa, conferir mensagens já em trânsito e preservar a fila. Consultar o provedor nos casos sem confirmação antes de repetir uma operação. Se for necessário restaurar aplicação e banco, interromper escritas e reconciliar primeiro os envios, cliques e bloqueios posteriores à cópia. Garantir que descadastros continuem válidos antes de reativar qualquer campanha.
