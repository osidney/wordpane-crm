import { getSql } from "@/lib/db";
import { encryptSecret, decryptSecret, type EncryptedValue } from "@/lib/crypto";
import type { SmtpInput } from "@/lib/smtp";
import { getBranding } from "@/server/branding";
import { renderAccountEmail, type MailKind, type PortalMailKind } from "./templates";

type Settings = Omit<SmtpInput, "password" | "pinLoginEnabled"> & {
  password: EncryptedValue | null;
  pinLoginEnabled: boolean;
};

export async function smtpSettings(org: string) {
  const [row] = await getSql()<Settings[]>`
    select enabled, pin_login_enabled as "pinLoginEnabled", host, port, security, username, password, from_email as "fromEmail",
           coalesce(reply_to, '') as "replyTo"
    from smtp_settings where organization_id=${org}`;
  return row ?? null;
}

export async function smtpEnabled(org: string) {
  const [row] = await getSql()<{enabled: boolean}[]>`select enabled from smtp_settings where organization_id=${org}`;
  return row?.enabled === true;
}

export async function emailLoginEnabled(org: string) {
  const [row] = await getSql()`select 1 from smtp_settings where organization_id=${org} and enabled and pin_login_enabled`;
  return Boolean(row);
}

export async function saveSmtpSettings(org: string, input: SmtpInput) {
  const pg = getSql();
  return pg.begin(async tx => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${"smtp:" + org}, 0))`;
    const [old] = await tx<{ username: string; host: string; password: EncryptedValue | null; pinLoginEnabled: boolean }[]>`
      select username, host, password, pin_login_enabled as "pinLoginEnabled" from smtp_settings where organization_id=${org}`;
    const reusePassword = old && old.host === input.host && old.username === input.username;
    const password = input.username
      ? input.password ? encryptSecret(input.password) : reusePassword ? old.password : null
      : null;
    if (input.username && !password) return false;

    const pinLoginEnabled = input.enabled && (input.pinLoginEnabled ?? old?.pinLoginEnabled ?? false);
    await tx`insert into smtp_settings(organization_id, enabled, pin_login_enabled, host, port, security, username, password, from_email, reply_to)
      values(${org},${input.enabled},${pinLoginEnabled},${input.host},${input.port},${input.security},${input.username},
        ${password ? JSON.stringify(password) : null}::jsonb,${input.fromEmail},${input.replyTo || null})
      on conflict(organization_id) do update set enabled=excluded.enabled, pin_login_enabled=excluded.pin_login_enabled,
        host=excluded.host, port=excluded.port,
        security=excluded.security, username=excluded.username, password=excluded.password,
        from_email=excluded.from_email, reply_to=excluded.reply_to`;
    if (!pinLoginEnabled && old?.pinLoginEnabled) await tx`delete from login_email_code where organization_id=${org}`;
    return true;
  });
}

export async function sendAccountEmail(input: {
  org: string; to: string; name: string; url: string;
} & ({ kind: Exclude<MailKind | PortalMailKind, "loginCode" | "portalCode" | "portalPasswordCode"> | "test" } | { kind: "loginCode" | "portalCode" | "portalPasswordCode"; code: string })) {
  const settings = await smtpSettings(input.org);
  if (!settings?.enabled || (input.kind === "loginCode" && !settings.pinLoginEnabled)) return false;
  const branding = await getBranding(input.org);
  let icon: Buffer | undefined;
  try {
    const { appIconResponse } = await import("@/server/app-icon");
    const response = await appIconResponse(192, "any", input.org);
    icon = Buffer.from(await response.arrayBuffer());
  } catch {
    // O nome da marca fica legível também quando a imagem não está disponível.
  }
  const logoUrl = icon ? "cid:logo-crm" : new URL("/api/branding/app-icon?size=192", input.url).href;
  const content = renderAccountEmail({ ...input, branding, logoUrl });
  const transport = await openSmtpTransport(settings);
  try {
    const result = await transport.sendMail({
      ...content,
      from: { name: branding.name.replace(/[\r\n]+/g, " "), address: settings.fromEmail },
      to: input.to,
      replyTo: settings.replyTo || undefined,
      attachments: icon ? [{ filename: "marca.png", contentType: "image/png", content: icon, cid: "logo-crm" }] : [],
    });
    return result.accepted.length > 0;
  } finally {
    transport.close();
  }
}

/** Transporte transacional da organização. Quem abriu deve encerrá-lo em finally. */
export async function openSmtpTransport(settings: Settings) {
  const { default: nodemailer } = await import("nodemailer");
  return nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.security === "tls",
    requireTLS: settings.security === "starttls",
    tls: { minVersion: "TLSv1.2" },
    auth: settings.username && settings.password
      ? { user: settings.username, pass: decryptSecret(settings.password) }
      : undefined,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
