# Revisão e assinatura no Portal do cliente

## Fluxo

1. Em Serviços, o gestor do CRM prepara o plano e o modelo. Um contrato emitido pela equipe ou uma contratação direta gera uma versão pendente. Orçamentos e pedidos sujeitos a aprovação aguardam a emissão.
2. Em Contratos, use Copiar link de assinatura para disponibilizar o endereço. O link identifica o contrato e exige autenticação no portal. O cliente também encontra a ação em Meus contratos ou Meus serviços.
3. O gestor do cadastro consulta preço, vigência, condições e texto, digita o nome completo e marca as duas confirmações. A prévia representa o texto digitado. O fluxo não solicita certificado ou desenho manuscrito.
4. Ao confirmar, o servidor verifica organização, contato, gestor ativo, estado, prazo e versão dentro da transação. Guarda a evidência criptografada. A confirmação não ativa o serviço nem inicia cobrança por si só.
5. O cliente pode baixar o PDF com identificação da versão, nome e data. IP e navegador são reservados ao comprovante administrativo. Contratos antigos continuam exibindo o aceite existente, sem inventar o nome de quem assinou. Para novas condições em serviço já vigente, emita um aditivo com novo aceite.

## Páginas públicas do WhatsApp

- Agenda de reunião em /api/public/sales/[token]. Diferenciar falha de disponibilidade de ausência de horários. Confirmar o dia, horário e fuso antes da reserva.
- Cadastro em /completar-cadastro e faturamento em /cadastro-faturamento. Preservar acesso por link individual, retorno à conversa e consentimentos opcionais.

## Validação

Use o simulador local com os scripts testar-comercio.mjs e testar-cadastro-publico.mjs em scripts/local. O primeiro utiliza uma sessão temporária, dados fictícios e exclui as entradas do teste ao terminar. O segundo intercepta os endpoints de cadastro. Teste de agenda em tests/unit/public-booking.test.ts. Não usar tokens de clientes em capturas ou fixtures.
