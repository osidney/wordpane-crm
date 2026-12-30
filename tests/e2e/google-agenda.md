# Google Agenda e Meu Dia

Execute somente na instalação local, com o simulador do Google conectado,
o CRM em `127.0.0.1:3220`, fuso de São Paulo e visibilidade padrão. Com Docker
e Chrome disponíveis, execute `node --env-file=.env.local-test scripts/e2e-google-agenda.mjs`.
O roteiro autentica a conta de teste, usa o simulador local e remove apenas
os eventos temporários criados pelo próprio teste.

1. Em Configurações → Atendimento → Horários, confirme as três opções de visibilidade.
2. No simulador, marque 31/12 e 01/01 como ocupados o dia inteiro. Confira a
   identificação Google Agenda no topo e a ausência de um bloqueio adicional em 02/01.
3. Compare as cinco visualizações em tela grande e celular. Confira os filtros
   de origem, o título privado oculto e a ausência de ações de edição.
4. Mude o evento para um único intervalo em 01/01 e exclua-o. Confira a retirada
   do bloqueio em 31/12, a nova faixa e a remoção após atualizar.
5. Confira um bloqueio de hoje no Meu Dia e o link para a Agenda.

## Cenários complementares em testes unitários

Verifique o acesso negado e a conexão indisponível. Nenhum título privado ou erro
do provedor deve aparecer. Os itens do CRM devem permanecer visíveis mesmo com
falha de rede. Confira que reuniões vinculadas não aparecem novamente como
eventos externos e que eventos livres e cancelados não bloqueiam horários.
