# Homologação do CRM instalado em aparelhos físicos

Use uma instância de homologação com HTTPS válido e acessível pelo aparelho. No celular, `127.0.0.1:3220` aponta para o próprio telefone. Para o computador de desenvolvimento, esse endereço continua sendo a entrada local. Use somente usuários, conversas e dados fictícios, sem clientes ou canais de produção.

Repita em Android, iPhone e, se aplicável, computador. Registre aparelho, sistema, navegador, versão do CRM e resultado por etapa. Marque recursos sem suporte ou sem ambiente adequado como **pendentes**.

1. **Instalar.** No perfil, abra **Instalar CRM** e siga o guia do dispositivo. Abra pelo ícone, faça login se solicitado e confira marca, Caixa de entrada e, no celular, os atalhos permitidos e **Mais**.
2. **Reabrir sem rede.** Após abrir conectado, feche o CRM, desligue os dados móveis e o Wi-Fi e abra pelo ícone. Confira **Sem conexão** e **Tentar novamente**. Restabeleça a rede e verifique o retorno automático sem reenviar ações.
3. **Conferir o indicador.** Com o PWA aberto, use uma conversa fictícia com mensagens não lidas. Em sistemas compatíveis, compare o número no ícone com o do menu. Leia todas e confira a limpeza. Com o app fechado, confira a sincronização ao reabrir.
4. **Testar o dispositivo.** Em **Meu perfil → Avisos em segundo plano**, toque em **Testar aviso local** e permita as notificações se solicitado. Verifique o aviso silencioso. Isso testa apenas o aparelho. Se houver bloqueio, revise as permissões do sistema e do navegador e toque em **Verificar novamente**.
5. **Validar entrega remota.** Somente com [Web Push configurado](pwa-push.md) e canal de teste autorizado, ative os avisos em dois dispositivos com usuários de permissões diferentes. Feche o CRM. Simule uma entrada direta em uma conversa comum visível só ao primeiro usuário. Conversas de laboratório, grupos e arquivadas ficam de fora. Confira que apenas o primeiro recebe o aviso, sem nome ou texto do cliente. Toque e confira a conversa aberta.
6. **Revogar.** Desative os avisos e repita a entrada com o CRM fechado. Reative e, em outra sessão da mesma conta, encerre a sessão do aparelho em **Configurações → Instalar CRM → Minhas sessões**. Repita com outra mensagem. Confira ausência de novos avisos nos dois casos e exigência de login ao reabrir.
7. **Atualizar.** Durante uma troca planejada de versão na homologação, mantenha o PWA anterior aberto com texto fictício em edição. Volte ao app após um minuto ou aguarde a consulta periódica de 15 minutos. Em **Atualizar**, escolha **Agora não** e confira que o texto permaneceu. Em outra sessão ainda na versão anterior, salve o trabalho, confirme **Recarregar** e confira a nova versão no menu da conta.

Ao terminar, encerre as sessões de teste. Registre separadamente a entrega local e a remota, sem capturar credenciais ou dados pessoais.
