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
