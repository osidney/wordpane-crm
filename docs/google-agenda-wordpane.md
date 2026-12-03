# Google Agenda e Meet da WordPane

Na central, habilite a API Google Calendar no projeto Google Cloud da WordPane e configure o consentimento para o escopo `https://www.googleapis.com/auth/calendar.events`. Crie um cliente OAuth do tipo **Aplicativo da Web**. Cadastre o endereço de retorno da central, por exemplo `https://crm.wordpane.com/api/google/wordpane`. Para distribuição pública, configure o público externo e conclua a verificação que o Google solicitar.

No ambiente privado do serviço do CRM central, configure `WORDPANE_GOOGLE_CLIENT_ID` e `WORDPANE_GOOGLE_CLIENT_SECRET` e reaplique o deploy. A central usa o endereço público definido em `APP_BASE_URL`. Para conectar a agenda da própria central, essas duas credenciais são suficientes.

## Instalações de clientes

Gere uma chave exclusiva para cada instalação com `openssl rand -hex 32`. Na central, configure `WORDPANE_GOOGLE_INSTALLATIONS` com um objeto JSON que associa cada origem HTTPS completa à sua chave. Na instalação correspondente, configure `WORDPANE_GOOGLE_BROKER_ORIGIN` com a origem HTTPS da central e `WORDPANE_GOOGLE_INSTALLATION_KEY` com a chave individual. A origem cadastrada deve coincidir exatamente com a origem de `APP_BASE_URL` da instalação. Reaplique as configurações dos serviços. Se o domínio da instalação mudar, registre a nova origem e reconecte a agenda.

Em **Configurações → Agenda**, escolha **Google Calendar + Meet**, clique em **Conectar Google Agenda**, selecione a conta e autorize. O CRM testa o acesso ao calendário principal antes de marcar a conta como conectada. Para mudar o organizador, use **Trocar conta**. **Desconectar** remove do CRM as credenciais salvas. O titular também pode revogar a permissão na conta Google.
