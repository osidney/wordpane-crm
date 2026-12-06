# Cadastro com consulta de CNPJ e CEP

A ficha de Contatos e o formulário público de cadastro consultam a BrasilAPI quando o CNPJ numérico ou alfanumérico está completo e os dígitos verificadores são válidos. Nome da empresa, razão social, e-mail e endereço cadastral preenchem os campos disponíveis. A consulta de CEP usa ViaCEP e preenche logradouro, bairro, município, UF e país quando disponíveis. Os valores inseridos manualmente ou já salvos prevalecem.

A razão social é armazenada no perfil da empresa e usada em novas propostas e no cadastro de faturamento quando ainda não existe um pagador próprio. O nome já usado na conversa continua registrado.

As consultas do formulário público exigem um link vigente e usam apenas os identificadores da consulta nos provedores. O link permanece no fragmento da URL e segue o fluxo existente de preenchimento e confirmação. Consultas indisponíveis permitem preencher manualmente.

A página externa usa a marca definida no CRM, controles responsivos, seções opcionais recolhidas e orientações para voltar ao atendimento.
