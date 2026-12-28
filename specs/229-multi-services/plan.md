# Plano de implantação

1. Conferir a versão instalada, criar cópia restaurável do PostgreSQL e testar a atualização em ambiente isolado com provedores simulados.
2. Atualizar o esquema e a aplicação em conjunto. O índice parcial exige os novos escritores de cartões. Evitar versões concorrentes.
3. Validar os clientes existentes, a criação de uma segunda oportunidade, os filtros e um aceite repetido. Conferir que as permissões e a visibilidade no portal continuam restritas.
4. Habilitar o compartilhamento individualmente após revisar cada nome público.
5. Para reversão, interromper escritas e restaurar aplicação e banco compatíveis. Guardar os registros posteriores para reconciliação.
