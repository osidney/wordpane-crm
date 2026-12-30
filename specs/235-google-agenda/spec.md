# 235 — Eventos do Google Agenda no CRM

Uma empresa que usa o Google para verificar disponibilidade deve conseguir
conferir os mesmos compromissos na Agenda e no Meu Dia. Ao marcar uma ausência
de 31 de dezembro até 1º de janeiro, a equipe vê os dois dias ocupados.

## Critérios de aceite

- Uma conta conectada por empresa. A Agenda respeita o módulo, a organização,
  os filtros de origem e o responsável. Um evento sem responsável no CRM
  não é atribuído ao usuário que está consultando a tela.
- Dias inteiros preservam as datas civis, com fim exclusivo. Horários são
  exibidos no fuso da empresa. Eventos que atravessam a meia-noite aparecem
  em cada data abrangida. Eventos livres mantêm o status Livre.
- Ao atualizar, alterações e cancelamentos externos se refletem na tela.
  Uma reunião do CRM vinculada ao Google continua representada pelo registro
  interno com as permissões e ações originais.
- Eventos externos não geram clientes, tarefas, mensagens, lembretes ou vendas.
  Falhas na integração preservam os compromissos locais. A confirmação de
  reservas continua consultando o provedor independentemente da tela.

## Limites

O calendário configurado é o mesmo usado para a disponibilidade. Os eventos
externos são somente leitura. Mudanças em reuniões originadas no CRM devem ser
feitas no CRM. A conexão não concede acesso a outro calendário da conta.
