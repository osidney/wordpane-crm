# Persistência e privacidade

A migração 0260 acrescenta a preferência `calendar_settings.google_visibility`
por empresa. O valor inicial `busy` mostra horários e disponibilidade. `hidden`
oculta os eventos. `public` permite somente títulos explicitamente públicos
para perfis sem restrição de escopo.

As respostas externas ficam na memória durante a consulta. A tela recebe um
identificador opaco por empresa, evento e data. A tabela de reservas identifica
eventos já vinculados por `organization_id` e `external_ref`, mesmo quando a
reunião não puder ser lida pelo usuário. Não há armazenamento do título, dos
convidados ou da descrição no CRM.
