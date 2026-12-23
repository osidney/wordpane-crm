import { describe, expect, it } from "vitest";
import { DEFAULT_BRANDING, resolveAccentSet } from "@/lib/branding";
import { renderAccountEmail, systemTemplates } from "@/server/mail/templates";

describe("E-mails de conta", () => {
  const inputs = {
    branding: { ...DEFAULT_BRANDING, name: "CRM & Equipe", accent: "#0d5bff" },
    name: "<Mariana>",
    url: "https://crm.example/redefinir-senha?token=teste&convite=1",
    logoUrl: "cid:logo-crm",
  };

  it.each(Object.keys(systemTemplates) as Array<keyof typeof systemTemplates>)("renderiza %s em HTML e texto", kind => {
    const code = kind.endsWith("Code") ? "004812" : undefined;
    const message = renderAccountEmail({ ...inputs, kind, code });
    expect(message.html).toContain("<h1");
    expect(message.html).toContain("CRM &amp; Equipe");
    expect(message.html).not.toContain("<Mariana>");
    expect(message.text).toContain(code ?? inputs.url);
    if (code) expect(message.html).not.toContain("token=teste");
  });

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

  it("identifica o código exclusivo para senha do portal sem links de acesso", () => {
    const mail = renderAccountEmail({ ...inputs, kind: "portalPasswordCode", code: "003926" });
    expect(mail.subject).toContain("nova senha do portal");
    expect(mail.html).toContain("003926");
    expect(mail.text).toContain("003926");
    expect(mail.text).toContain("Segurança");
    expect(mail.text).not.toContain(inputs.url);
  });

  it("usa instruções distintas para acesso e redefinição", () => {
    const welcome = renderAccountEmail({ ...inputs, kind: "welcome", url: "https://crm.example/login" });
    const reset = renderAccountEmail({ ...inputs, kind: "reset" });
    expect(welcome.text).toContain("Acessar o CRM – https://crm.example/login");
    expect(reset.text).toContain("Redefinir minha senha – " + inputs.url);
    expect(reset.text).toContain("O link vale por 1 hora");
  });

  it("mostra o código de acesso na mensagem com a marca da empresa e sem link de redefinição", () => {
    const mail = renderAccountEmail({ ...inputs, kind: "loginCode", code: "048256" });
    expect(mail.subject).toBe("Seu código de acesso · CRM & Equipe");
    expect(mail.html).toContain("CRM &amp; Equipe");
    expect(mail.html).toContain("048256");
    expect(mail.text).toContain("\n\n048256\n\n");
    expect(mail.text).toContain("10 minutos");
    expect(mail.text).not.toContain(inputs.url);
    expect(mail.html).not.toContain("redefinir-senha");
  });
});
