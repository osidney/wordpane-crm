# Primeira campanha em homologação

Use uma empresa descartável com dados fictícios, SMTP de captura sem retransmissão e credenciais exclusivas de teste. Mantenha bloqueada a saída para destinatários reais.

1. Em **E-mail marketing**, salve o SMTP de captura e o remetente com os envios desabilitados.
2. Registre autorização de teste para um contato fictício e aplique uma etiqueta exclusiva. Em **Público**, salve uma lista por essa etiqueta. Confira a existência de um único endereço apto.
3. Crie um rascunho e, no editor, inclua uma saudação com `{{primeiro_nome}}` e um botão para uma página controlada de teste. Salve o modelo, abra a prévia e envie um teste pessoal ao capturador.
4. Habilite os envios apenas nessa empresa. Selecione versão única e revise o endereço, o total e os links. Confirme o envio. Em **Resultados**, confira o histórico.
5. Abra o e-mail da campanha no capturador e valide o clique. Confirme o descadastro pelo rodapé. Confira em Público que o contato saiu dos aptos e desabilite os envios.

Consulte o [guia operacional](../../docs/email-marketing.md) para testes A/B/C e jornadas e o [roteiro completo de validação](../../tests/e2e/email-marketing.md) para cenários de falha.
