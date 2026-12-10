# Implementação

- Ampliar a integração existente do Instagram para consultar publicações, comentários e Stories, mantendo credenciais no servidor e escopo por organização e conta.
- Registrar políticas por mídia e eventos de Stories. Manter a deduplicação por evento e serializar a regra por pessoa durante a aquisição do disparo.
- Reusar a Caixa de entrada para Direct, o provedor de IA da organização e os componentes visuais comuns do CRM.
- Validar os dois formatos de provedor com fixtures e testar o histórico, a repetição, a persistência e as telas em ambiente local.
