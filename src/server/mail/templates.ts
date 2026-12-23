import { resolveAccentSet, type Branding } from "@/lib/branding";

export const mailTemplates = {
  welcome: "Boas-vindas",
  invitation: "Convite para a equipe",
  reset: "Redefinição de senha",
  loginCode: "Código de acesso",
} as const;

export type MailKind = keyof typeof mailTemplates;
export type PortalMailKind = "portalInvite" | "portalCode" | "portalPasswordCode" | "portalUpdate" | "academyInvite" | "academyReminder" | "academyNews";

export const systemTemplates = {
  ...mailTemplates,
  portalInvite:"Convite para o portal",
  portalCode:"Código do portal",
  portalPasswordCode:"Nova senha do portal",
  portalUpdate:"Atualização de solicitação",
  academyInvite:"Curso liberado",
  academyReminder:"Lembrete de treinamento",
  academyNews:"Nova aula disponível",
} satisfies Record<MailKind | PortalMailKind,string>;

const escapeHtml = (value: string) => value
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

export function renderAccountEmail({
  kind, branding, name, url, logoUrl, code,
}: { kind: MailKind | PortalMailKind | "test"; branding: Branding; name: string; url: string; logoUrl: string; code?: string }) {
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
    loginCode: {
      title: "Seu código de acesso",
      body: `Digite este código na tela de login de ${brand}.`,
      action: "Abrir o CRM",
      note: "O código vale por 10 minutos e pode ser usado uma vez. Se você não pediu o código, ignore este e-mail.",
    },
    portalInvite: {
      title: "Seu acesso ao Portal do cliente",
      body: `Você recebeu acesso ao portal de ${brand}. Entre com este e-mail para receber seu código.`,
      action: "Acessar o portal",
      note: "No portal você encontra as informações que a empresa compartilhou com sua conta.",
    },
    portalCode: {
      title: "Seu código do Portal do cliente",
      body: `Digite este código para acessar o portal de ${brand}.`,
      action: "Acessar o portal",
      note: "O código vale por 10 minutos e pode ser usado uma vez. Se você não pediu o código, ignore este e-mail.",
    },
    portalPasswordCode: {
      title: "Confirme a nova senha do portal",
      body: `Digite este código na área Segurança do portal de ${brand} para definir sua senha. Nunca compartilhe este código.`,
      action: "Acessar o portal",
      note: "O código vale por 10 minutos. Se não reconhece a solicitação, ignore este e-mail e revise suas sessões ativas.",
    },
    academyReminder: {
      title:"Continue seu treinamento",body:`Seu curso em ${brand} está disponível. Retome os estudos pelo portal.`,action:"Acessar curso",note:"Use o e-mail do seu cadastro.",
    },
    academyNews: {
      title:"Nova aula disponível",body:`Há novidades no seu curso em ${brand}.`,action:"Ver aulas",note:"Use o e-mail do seu cadastro.",
    },
    academyInvite: {
      title: "Seu treinamento está disponível",
      body: `A equipe de ${brand} liberou um treinamento para você no portal do cliente.`,
      action: "Acessar curso",
      note: "Entre com o endereço de e-mail que recebeu este convite.",
    },
    portalUpdate: {
      title: "Sua solicitação foi atualizada",
      body: `A equipe de ${brand} publicou uma atualização. Acesse o portal para acompanhá-la.`,
      action: "Ver solicitação",
      note: "O histórico e as respostas ficam disponíveis no portal.",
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
  const { accent, fg, soft, tint, text: ink } = resolveAccentSet(branding.accent);
  const brandLabel = escapeHtml(brand);
  const actionUrl = escapeHtml(url);
  const loginCode = (kind === "loginCode" || kind === "portalCode" || kind === "portalPasswordCode") ? (code ?? "") : null;
  const text = [
    brand, content.title, greeting, content.body, loginCode ?? `${content.action} – ${url}`, content.note,
  ].join("\n\n");
  // Outlook e leitores sem gradiente ainda recebem a cor sólida da faixa.
  const category = kind.startsWith("academy") ? "Cursos e treinamentos" : kind.startsWith("portal") ? "Portal do cliente" : "Acesso ao CRM";
  const band = "#0b302b";
  const pattern = [
    "repeating-radial-gradient(circle at 90% 32%, transparent 0 23px, rgba(255,255,255,.12) 24px 25px, transparent 26px 49px)",
    `linear-gradient(120deg, ${band} 24%, ${accent}50 100%)`,
  ].join(",");
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;background:#f2f5f4;color:#192622;font-family:Arial,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f2f5f4">
    <tr><td align="center" style="padding:20px 12px">
      <!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:560px;border:1px solid #dce7e2;border-radius:18px">
        <tr><td bgcolor="${band}" style="padding:26px 24px;background-color:${band};background-image:${pattern};border-radius:17px 17px 0 0">
          <table role="presentation" cellspacing="0" cellpadding="0">
            <tr>
              <td width="36" height="36" bgcolor="${tint}" style="border-radius:10px">
                <img src="${escapeHtml(logoUrl)}" alt="" width="36" height="36" style="display:block;border-radius:10px">
              </td>
              <td style="padding-left:12px;color:#e1f3ea;font-size:14px;line-height:1.35;font-weight:bold">${brandLabel}</td>
            </tr>
          </table>
          <h1 style="margin:16px 0 0;color:#ffffff;font-size:26px;font-weight:bold;letter-spacing:-.6px;line-height:1.15">${content.title}</h1>
        </td></tr>
        <tr><td style="padding:24px;font-size:15px;line-height:1.55">
          <p style="margin:0 0 14px;color:${ink};font-size:11px;font-weight:bold;letter-spacing:1px;text-transform:uppercase">${category}</p>
          <p style="margin:0 0 8px;font-weight:bold">${escapeHtml(greeting)}</p>
          <p style="margin:0 0 20px">${escapeHtml(content.body)}</p>
          ${loginCode !== null ? `<p style="margin:0;text-align:center;background:${tint};padding:16px 4px;border-radius:12px;font:bold 27px monospace;letter-spacing:.16em;color:${ink}">${escapeHtml(loginCode)}</p>` : `<table role="presentation" cellspacing="0" cellpadding="0">
            <tr><td bgcolor="${accent}" style="border-radius:10px;mso-padding-alt:12px 18px">
              <a href="${actionUrl}" style="display:inline-block;padding:12px 18px;mso-padding-alt:0;font-size:14px;font-weight:bold;color:${fg};text-decoration:none">${content.action}</a>
            </td></tr>
          </table>`}
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:22px">
            <tr><td bgcolor="${tint}" style="padding:12px 14px;border:1px solid ${soft};border-left:3px solid ${accent};border-radius:9px;color:#233a30;font-size:13px;line-height:1.5">
              ${escapeHtml(content.note)}
            </td></tr>
          </table>
        </td></tr>
        ${loginCode !== null ? "" : `<tr><td bgcolor="#f8faf9" style="padding:15px 24px;border-top:1px solid #dce7e2;border-radius:0 0 17px 17px;color:#475751;font-size:12px;line-height:1.55;word-break:break-word;overflow-wrap:anywhere">
          Se o botão não abrir, copie este endereço<br>
          <a href="${actionUrl}" style="color:${ink};text-decoration:underline;word-break:break-all">${actionUrl}</a>
        </td></tr>`}
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
  return { subject, text, html };
}
