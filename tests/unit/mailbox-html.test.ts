import PostalMime from "postal-mime";
import { describe, expect, it } from "vitest";
import { renderMailHtml } from "@/server/mailbox/html";

describe("visualização de e-mails em HTML", () => {
  it("mantém a estrutura do e-mail e recupera imagens incorporadas", () => {
    const body = '<table><tr><td style="color:#284244">Olá<img src="cid:logo%40email"></td></tr></table>';
    const result = renderMailHtml(body,[{name:"logo.png",cid:"<logo@email>",mime:"image/png",data:"QUJD"}],false);
    expect(result.html).toContain("<table>");
    expect(result.html).toContain("color:#284244");
    expect(result.html).toContain("data:image/png;base64,QUJD");
    expect(result.hasRemoteImages).toBe(false);
  });

  it("só inclui imagens remotas quando solicitadas", () => {
    const body = '<img src="https://mail.example/logo.png" alt="Logo"><img src="http://mail.example/logo.png"><img src="/privado">';
    expect(renderMailHtml(body,[],false)).toEqual({html:"<span>Logo</span><span></span><span></span>",hasRemoteImages:true});
    const {html} = renderMailHtml(body,[],true);
    expect(html).toContain('src="https://mail.example/logo.png"');
    expect(html).toContain('referrerpolicy="no-referrer"');
    expect(html).not.toContain('http://mail.example');
    expect(html).not.toContain('/privado');
  });

  it("remove elementos ativos e atributos fora da lista permitida", () => {
    const body = '<script>ativo</script><iframe></iframe><form><input></form><a href="javascript:void(0)">Olá</a>'
      + '<img src="data:image/svg+xml;base64,AAAA" onerror="handler()" srcset="https://mail.example/logo.png">'
      + '<p style="background-image:url(https://mail.example/a);color:#222">Rodapé</p>';
    const {html} = renderMailHtml(body,[],false);
    expect(html).toBe('<a>Olá</a><span></span><p style="color:#222">Rodapé</p>');
  });
});

describe("origem MIME e visualização", () => {
  it("não inventa HTML para mensagens de texto simples", async () => {
    const mail = await PostalMime.parse("Content-Type: text/plain; charset=utf-8\r\n\r\nOlá");
    expect(mail.html).toBeFalsy();
    expect(mail.text?.trim()).toBe("Olá");
  });

  it("separa as duas versões e preserva apenas estilos permitidos", async () => {
    const mail = await PostalMime.parse([
      "MIME-Version: 1.0",
      'Content-Type: multipart/alternative; boundary="crm"',
      "", "--crm", "Content-Type: text/plain", "", "Alternativa",
      "--crm", "Content-Type: text/html", "",
      '<style>.banner{color:red}</style><p class="banner" style="font-weight:bold">Oferta</p>',
      "--crm--", "",
    ].join("\r\n"));
    expect(mail.text?.trim()).toBe("Alternativa");
    expect(mail.html).toContain(".banner");
    const { html } = renderMailHtml(mail.html!, [], false);
    expect(html).toContain('style="font-weight:bold"');
    expect(html).toContain("Oferta");
    expect(html).not.toContain("banner");
  });
});
