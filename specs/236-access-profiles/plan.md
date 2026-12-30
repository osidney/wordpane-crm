# Implementação

1. Adicionar perfis da empresa, revisão de acesso do membro, vínculo opcional do convite e marcador de histórico. Nenhum papel existente muda na migração.
2. Centralizar modelos, dependências e cálculo de acesso efetivo. Continuar usando o autorizador por módulo e as restrições de conexão e de conversa.
3. Serializar as gravações por empresa. Conferir titular, versão, pessoas e convites dentro da transação. Aplicar a política de cada perfil ao membro e registrar a ação.
4. Expor a biblioteca no cadastro e nas configurações. Permitir prévia, duplicação, revisão de impacto e exceções individuais explícitas.
5. Verificar fluxos em PostgreSQL descartável e navegador. A aplicação local persistente recebe apenas a atualização da imagem e a migração aditiva.
