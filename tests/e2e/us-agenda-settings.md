# Agenda — configurar e simular sem enviar avisos

Com o CRM local em 127.0.0.1 na porta 3220 e o simulador ativo, execute
`node --env-file=.env.local-test scripts/local/testar-agenda-configuracoes.mjs`.
A variável opcional VISUAL_DIR indica onde gravar capturas de teste.

1. Acessar a Agenda como administrador. Conferir o cabeçalho de Configurações, o retorno a Módulos, a busca lateral com Horários selecionado, um único título Agenda e as quatro abas. A autenticação, a leitura inicial e o cálculo de horários usam a aplicação local.
2. Com horários de teste, verificar a largura do formulário no computador, tablet e celular. No celular, abrir o seletor Horários, conferir a busca e fechar o seletor. Em um dia com dois turnos, tentar sobrepô-los, corrigir e copiar para os demais dias. Descartar e verificar a restauração.
3. Alterar a duração sem salvar. Abrir a visão do cliente, selecionar horário, confirmar a simulação e retornar. Não deve haver requisição de criação de reunião.
4. Conferir as prévias em Confirmações. Alterar o lembrete por e-mail e passar a Equipe e funil. Simular falha de gravação e reenviar. Só devem sair a duração e o lembrete modificados. O teste intercepta as gravações no navegador.
5. Abrir diretamente #lembretes. Repetir com permissão de consulta e conferir que os ajustes administrativos não aparecem.

Para homologar integrações externas, usar uma organização de teste com credenciais próprias. Conferir o retorno do OAuth, os bloqueios de um dia inteiro e as condições de SMTP antes de fazer qualquer envio real.
