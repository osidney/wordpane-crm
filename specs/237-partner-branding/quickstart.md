# Validação local

Execute `BRANDING_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/platform-branding.test.ts tests/unit/settings-center.test.ts` com Docker local disponível. O teste integrado usa um banco temporário.

- No CRM direto, salve uma identidade local e confirme a tela **Marca**.
- Em uma instalação de teste gerenciada com `WORDPANE_MANAGED_BRANDING=1`, confira que **Instalar** aguarda a configuração antes do primeiro cadastro.
- Na conta titular de teste, selecione **Parceiros → Marca dos CRMs**. Defina um padrão e aguarde a confirmação. Confira o login, o portal e a aparência. A moeda permanece editável e não há opção local de troca de marca.
- Aplique uma marca exclusiva ao segundo CRM e mude o padrão. Ele deve preservar a exceção.
- Devolva a edição ao cliente e confira a identidade anterior. Mantenha o domínio e o cadastro inalterados.
