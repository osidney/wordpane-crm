# Registros dos módulos de negócios na conversa

O painel Detalhes da Caixa de entrada mostra uma seção Registros do cliente quando o contato tem vínculos de negócios visíveis. O componente apresenta título, contexto, situação, data relevante quando houver e link para a tela do registro.

A API usa o identificador da conversa autenticada para resolver o contato da mesma empresa. Os módulos desativados ou inacessíveis são omitidos. Casos jurídicos respeitam também a permissão individual da ficha e a visibilidade da conversa vinculada ao caso. O cartão jurídico exibe somente título, área, situação e data do próximo prazo ou compromisso.

Advocacia, Agências, Estéticas, Barbearias, Clínicas, Pet shops, Academias e Cardápio e Pedidos usam consultas do próprio módulo e os mesmos cartões. Um novo módulo de negócios entra em `conversationBusinesses`, registra um leitor em `src/server/verticals/conversation.ts` e fornece um ícone. O leitor resolve dados por empresa e contato, aplica a regra de visibilidade do registro e aponta para um destino que verifica a autorização no servidor.
