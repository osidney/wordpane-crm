# Plano de integração

1. Aplicar a migração 0237_team_invites antes de iniciar o aplicativo. Instalações locais e imagens com o ponto de entrada padrão aplicam as migrações ao iniciar.
2. Manter o diretório de membros e o convite por SMTP existentes. Consultar os convites por link separadamente e apenas para o proprietário. Registrar operações de gestão pelo fluxo comum de Configurações.
3. Reaproveitar o layout público de login e os controles do CRM. Ler o fragmento no navegador e enviá-lo no corpo da solicitação. Removê-lo da barra de endereços ao concluir.
4. Validar o convite antes de calcular o hash de senha com Better Auth. Confirmar novamente o convite dentro da transação que cria usuário, credencial e vínculo. A autenticação seguinte é feita pelo Better Auth.
5. Aplicar os testes automatizados e o roteiro de validação. Em caso de retorno à aplicação anterior, preservar a tabela aditiva e revogar links pendentes antes de reabilitar a função se necessário.
