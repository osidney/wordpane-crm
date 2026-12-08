# Catálogo nativo Uazapi

- O catálogo de cada instância pertence à conta autenticada do WhatsApp Business. Resolva a conta a partir da conversa ou da conexão autorizada.
- O proprietário pode publicar produtos de Propostas, Agro e Cardápio. A publicação usa um código estável por produto para localizar e atualizar o item publicado na mesma conta.
- A listagem respeita o cursor da Uazapi. Produtos ocultos, restritos ou sem imagem não aparecem no seletor de carrosséis.
- Conversas, mensagens agendadas, campanhas e modelos Uazapi reaproveitam o seletor. A seleção preenche um rascunho de carrossel, seguindo as regras do fluxo de envio existente.
- Credenciais ficam no servidor e a publicação exige ação explícita. Erros de conta, de versão ou de produto são informados sem expor o token.
