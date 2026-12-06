import { resolveAccentSet, type Branding } from "@/lib/branding";

export const mailTemplates = {
  welcome: "Boas-vindas",
  invitation: "Convite para a equipe",
  reset: "Redefinição de senha",
} as const;

export type MailKind = keyof typeof mailTemplates;

const escapeHtml = (value: string) => value
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

export function renderAccountEmail({
  kind, branding, name, url, logoUrl,
}: { kind: MailKind | "test"; branding: Branding; name: string; url: string; logoUrl: string }) {
  const brand = branding.name.replace(/[\r\n]+/g, " ").trim();
  const content = {
    welcome: {
      title: "Sua conta está pronta",
      body: `Sua conta em ${brand} foi criada. Use seu e-mail e a senha temporária que a equipe compartilhou com você para entrar.`,
      action: "Acessar o CRM",
      note: "Se precisar escolher outra senha, use a opção Esqueci minha senha na tela de login.",
    },
    invitation: {
      title: "Você recebeu um convite",
      body: `Você foi convidado para fazer parte da equipe em ${brand}. Defina sua senha para concluir o primeiro acesso.`,
      action: "Definir minha senha",
      note: "O link vale por 1 hora. Se expirar, peça um novo convite à equipe.",
    },
    reset: {
      title: "Redefinição de senha",
      body: `Recebemos uma solicitação para redefinir a senha da sua conta em ${brand}.`,
      action: "Redefinir minha senha",
      note: "O link vale por 1 hora. Se você não pediu essa alteração, ignore este e-mail.",
    },
    test: {
      title: "Teste de envio concluído",
      body: `Este e-mail confirma que o servidor SMTP aceitou o envio de ${brand} para o seu endereço.`,
      action: "Abrir o CRM",
      note: "Enviado pela tela de configuração de e-mails.",
    },
  }[kind];
  const subject = `${content.title} · ${brand}`;
  const greeting = name.trim() ? `Olá, ${name.trim()}!` : "Olá!";
  const { accent, fg, tint, text: ink } = resolveAccentSet(branding.accent);
  const brandLabel = escapeHtml(brand);
  const actionUrl = escapeHtml(url);
  const text = [
    brand, content.title, greeting, content.body, `${content.action} – ${url}`, content.note,
  ].join("\n\n");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
    <body style="margin:0;background:#f2f5f4;color:#192622;font-family:Arial,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f5f4"><tr>
    <td align="center" style="padding:24px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #dce7e2;border-radius:18px">
        <tr><td style="background:${tint};padding:22px 28px;border-radius:18px 18px 0 0;border-bottom:3px solid ${accent}">
          <table role="presentation" cellspacing="0" cellpadding="0"><tr>
            <td style="padding-right:14px"><img src="${escapeHtml(logoUrl)}" alt="" width="44" height="44" style="display:block;border-radius:10px"></td>
            <td style="font-size:18px;font-weight:bold;color:${ink}">${brandLabel}</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:30px 28px;line-height:1.55">
          <h1 style="margin:0 0 20px;font-size:26px;line-height:1.2">${content.title}</h1>
          <p style="margin:0 0 8px">${escapeHtml(greeting)}</p>
          <p style="margin:0 0 24px">${escapeHtml(content.body)}</p>
          <table role="presentation" cellspacing="0" cellpadding="0"><tr>
            <td bgcolor="${accent}" style="border-radius:8px">
              <a href="${actionUrl}" style="display:inline-block;padding:12px 18px;font-weight:bold;color:${fg};text-decoration:none">${content.action}</a>
            </td>
          </tr></table>
          <p style="margin:22px 0 0;font-size:13px;color:#475751">${escapeHtml(content.note)}</p>
          <p style="margin:14px 0 0;font-size:12px;color:#475751;word-break:break-all">Se o botão não abrir, copie este endereço<br>
            <a href="${actionUrl}" style="color:${ink}">${actionUrl}</a>
          </p>
        </td></tr>
        <tr><td style="padding:15px 28px;border-top:1px solid #dce7e2;color:#475751;font-size:12px">${brandLabel}</td></tr>
      </table>
    </td></tr></table></body></html>`;
  return { subject, text, html };
}
