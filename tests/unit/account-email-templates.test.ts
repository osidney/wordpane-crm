import { describe, expect, it } from "vitest";
import { DEFAULT_BRANDING, resolveAccentSet } from "@/lib/branding";
import { renderAccountEmail } from "@/server/mail/templates";

describe("E-mails de conta", () => {
  const inputs = {
    branding: { ...DEFAULT_BRANDING, name: "CRM & Equipe", accent: "#0d5bff" },
    name: "<Mariana>",
    url: "https://crm.example/redefinir-senha?token=teste&convite=1",
    logoUrl: "cid:logo-crm",
  };

  it("inclui marca, cores, texto alternativo e escapa HTML no convite", () => {
    const mail = renderAccountEmail({ ...inputs, kind: "invitation" });
    expect(mail.subject).toBe("Você recebeu um convite · CRM & Equipe");
    expect(mail.html).toContain("CRM &amp; Equipe");
    expect(mail.html).toContain("&lt;Mariana&gt;");
    expect(mail.html).not.toContain("<Mariana>");
    expect(mail.html).toContain("cid:logo-crm");
    expect(mail.html).toContain(resolveAccentSet(inputs.branding.accent).accent);
    expect(mail.text).toContain(inputs.url);
    expect(mail.html).toContain("token=teste&amp;convite=1");
  });

  it("usa instruções distintas para acesso e redefinição", () => {
    const welcome = renderAccountEmail({ ...inputs, kind: "welcome", url: "https://crm.example/login" });
    const reset = renderAccountEmail({ ...inputs, kind: "reset" });
    expect(welcome.text).toContain("Acessar o CRM – https://crm.example/login");
    expect(reset.text).toContain("Redefinir minha senha – " + inputs.url);
    expect(reset.text).toContain("O link vale por 1 hora");
  });
});
