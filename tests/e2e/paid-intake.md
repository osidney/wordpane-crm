# Homologação local da captação de anúncios

Use somente um CRM de testes. Não ative envios de conversões, mensagens ou automações durante este roteiro. A integração é optativa e começa sem entradas. A variável de ambiente PAID_INTAKE_DISABLED=1 interrompe os webhooks mesmo se houver vínculos.

1. Como proprietário, ative Marketing e crie um webhook em Formulários. Selecione uma etapa aberta, um responsável de teste e o prazo para retorno.
2. Em Marketing, abra Captação de leads. Selecione Página externa, o webhook de teste e Testar exemplo. Verifique a mensagem de validação local e a ausência de um novo contato.
3. Cadastre uma entrada com chave aleatória exclusiva, de no mínimo 16 caracteres, sem espaços. Copie a URL para um cliente HTTP local controlado. O endereço deve usar HTTPS em ambiente acessível de fora do computador.
4. Envie POST com Content-Type application/json, Authorization Bearer seguido de espaço e da chave, e o corpo abaixo. Com is_test ativo, espere HTTP 200 e o estado Teste recebido, sem criar contatos.

```json
{
  "is_test": true,
  "lead_id": "demo-submission-18",
  "email": "ana-18@example.test",
  "name": "Ana Demonstração",
  "utm_source": "google",
  "campaign_id": "123",
  "ad_group_id": "456",
  "ad_id": "789",
  "audience_name": "Exemplo"
}
```

5. Em uma base descartável e isolada, remova is_test e reenvie duas vezes. Confirme uma única resposta em Formulários, um contato e uma negociação na etapa escolhida. Confira a próxima ação na Agenda. Uma campanha só deve ser associada no relatório se houver correspondência inequívoca nos dados sincronizados.
6. Envie outro lead_id com o mesmo e-mail. A nova resposta deve se vincular ao contato sem substituir a origem inicial. Em caso de dados conflitantes, revise em Formulários.
7. Teste chave inválida (403), ID de formulário diferente do configurado (403) e corpo acima de 256 KiB (413). Desative a entrada, confira o endereço antigo (404) e a preservação do histórico. Contas sem permissão de proprietário não podem listar, criar nem remover conexões.
8. Execute `pnpm exec vitest run tests/unit/paid-intake*.test.ts` com provedores simulados.

## Homologação opcional com contas de teste autorizadas

- [Google Ads](https://developers.google.com/google-ads/webhook/docs/testing) usa o JSON nativo com google_key. O botão de teste do Google envia is_test. Escolha e-mail ou telefone entre os campos. Se definir form_id, use o ID do formulário já salvo.
- [Meta Lead Ads](https://developers.facebook.com/docs/marketing-api/guides/lead-ads/retrieving/) usa o webhook de página leadgen, assinatura do corpo e consulta ao Graph com o token da página. Exige permissões de leads e anúncios. A consulta externa está bloqueada quando WORDPANE_LOCAL_SIMULATOR=1. Uma submissão real da ferramenta de testes da Meta pode criar um contato. Use uma página e um CRM dedicados.
- [TikTok Lead Forms via Make](https://ads.us.tiktok.com/resources/help/article/how-to-integrate-tiktok-lead-generation-with-make) usa um passo HTTP autenticado com o mesmo contrato da Página externa. Mapeie lead_id, form_id, nome, e-mail ou telefone, IDs de anúncio e ttclid quando fornecidos. Remova o exemplo de utm_source do Google. A origem TikTok é preenchida pelo CRM.
- Não incorpore as chaves no código público de páginas ou na URL. Use um servidor ou conector que proteja as credenciais. O status de exemplo local testa apenas a leitura dos campos, sem homologar a plataforma externa.
