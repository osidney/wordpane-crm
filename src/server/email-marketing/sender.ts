import { createHash, randomBytes } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { decryptSecret, encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { smtpSettings } from "@/server/mail/smtp";
import { getBranding } from "@/server/branding";
import { smtpInput } from "@/lib/smtp";
import { settingsSchema, type MailSettings } from "@/lib/email-marketing/campaign";
import { renderEmail, personalize, type EmailBlock } from "@/lib/email-marketing/blocks";
import { z } from "zod";
import { emailMarketingEnabled, MarketingError, requireEmailMarketing } from "./module";

export { MarketingError };
export class SendingPaused extends MarketingError {
  constructor() {
    super("O envio de e-mail marketing foi pausado.");
  }
}
export const configInput = settingsSchema.extend({
  selector: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,63}$/),
  transport: z.union([z.literal("system"), z.literal("keep"), smtpInput]),
});

export async function mailSettings(org: string): Promise<MailSettings> {
  const sql = getSql();
  const [[row], smtp, branding] = await Promise.all([
    sql`select sender,reply_to,enabled and exists(select from settings_module
     where organization_id=${org} and module='email_marketing') as enabled,
     from_email,daily_limit,interval_days,selector,transport is not null dedicated,callback_hash is not null callback
   from email_marketing_settings where organization_id=${org}`,
    smtpSettings(org),
    getBranding(org),
  ]);
  const dedicated = !!row?.dedicated,
    systemEmail = smtp?.enabled ? smtp.fromEmail : "";
  const fromEmail = dedicated ? String(row?.from_email) : systemEmail;
  return {
    sender: row?.sender ?? branding.name,
    replyTo: row?.reply_to ?? smtp?.replyTo ?? "",
    fromEmail,
    systemEmail,
    dedicated,
    enabled: !!row?.enabled && !!fromEmail && fromEmail === row.from_email,
    smtp: !!fromEmail,
    dailyLimit: row?.daily_limit ?? 1000,
    intervalDays: row?.interval_days ?? 3,
    callback: !!row?.callback,
    selector: row?.selector ?? "default",
  };
}

export async function saveConfig(org: string, s: z.infer<typeof configInput>) {
  const old = await mailSettings(org);
  const keep = s.transport === "keep";
  const useCustom = typeof s.transport === "object" ? s.transport : null;
  const email = useCustom ? useCustom.fromEmail : keep ? old.fromEmail : old.systemEmail;
  if (s.enabled && !email) throw new MarketingError("Configure um remetente SMTP antes de ativar o envio.");
  if (useCustom && useCustom.username && !useCustom.password)
    throw new MarketingError("Informe a senha do SMTP de marketing.");
  const cipher = useCustom
    ? JSON.stringify(encryptSecret(JSON.stringify({ ...useCustom, enabled: true })))
    : null;
  await getSql().begin(async (tx) => {
    await requireEmailMarketing(tx, org);
    await tx`insert into email_marketing_settings(organization_id,sender,reply_to,from_email,daily_limit,interval_days,enabled,transport,selector)
 values(${org},${s.sender},${s.replyTo},${email},${s.dailyLimit},${s.intervalDays},${s.enabled},${cipher}::text::jsonb,${s.selector})
 on conflict(organization_id) do update set sender=excluded.sender, reply_to=excluded.reply_to,from_email=excluded.from_email,
 daily_limit=excluded.daily_limit,interval_days=excluded.interval_days,enabled=excluded.enabled,selector=excluded.selector,updated_at=now(),
 transport=case when ${keep} then email_marketing_settings.transport else excluded.transport end`;
  });
}
export async function rotateCallback(org: string) {
  const token = randomBytes(32).toString("hex");
  const rows =
    await getSql()`update email_marketing_settings set callback_hash=${createHash("sha256").update(token).digest("hex")}
 where organization_id=${org} returning organization_id`;
  if (!rows.length) throw new MarketingError("Salve os ajustes antes de criar a chave.");
  return token;
}
export async function checkDomain(org: string) {
  const s = await mailSettings(org);
  const domain = s.fromEmail.split("@")[1];
  if (!domain) throw new MarketingError("Configure o e-mail do remetente.");
  async function check(name: string, re: RegExp) {
    try {
      return (await resolveTxt(name)).some((chunks) => re.test(chunks.join(""))) ? "Encontrado" : "Ausente";
    } catch (e) {
      return ["ENODATA", "ENOTFOUND"].includes((e as NodeJS.ErrnoException).code ?? "")
        ? "Ausente"
        : "Indisponível";
    }
  }
  const [SPF, DKIM, DMARC] = await Promise.all([
    check(domain, /^v=spf1\b/i),
    check(s.selector + "._domainkey." + domain, /\bp=\s*[a-z0-9+/]/i),
    check("_dmarc." + domain, /^v=DMARC1\b/i),
  ]);
  return { SPF, DKIM, DMARC };
}

export type Sender = Pick<MailSettings, "sender" | "replyTo" | "fromEmail">;
export const identity = ({ sender, replyTo, fromEmail }: Sender) => ({ sender, replyTo, fromEmail });

// A reserva pode anteceder uma pausa. Confirme o estado imediatamente antes
// de chamar o SMTP, sem manter transações abertas durante o transporte.
async function sendingAllowed(org: string, jobId?: string) {
  if (!jobId) return emailMarketingEnabled(org);
  const [row] = await getSql()`select 1 from email_marketing_jobs j
    join settings_module m on m.organization_id=j.organization_id and m.module='email_marketing'
    join email_marketing_settings s on s.organization_id=j.organization_id and s.enabled
    join email_marketing_campaigns c on c.organization_id=j.organization_id and c.id=j.campaign_id
    where j.organization_id=${org} and j.id=${jobId} and j.state='sending'
      and c.state in ('running','testing','journey') and c.sender->>'fromEmail'=s.from_email
      and (c.journey_id is null or exists(select 1 from email_marketing_journeys f
        where f.organization_id=c.organization_id and f.active and f.id::text||':'||f.version::text=c.journey_id))`;
  return !!row;
}

export async function sendEmail(
  org: string,
  from: Sender,
  to: { email: string; name: string },
  content: { subject: string; preheader: string; blocks: EmailBlock[] },
  job?: { id: string; token: string },
) {
  const [row] = await getSql()<
    { transport: EncryptedValue | null; enabled: boolean; from_email: string }[]
  >`select s.transport,s.enabled,s.from_email from settings_module m
    left join email_marketing_settings s on s.organization_id=m.organization_id
    where m.organization_id=${org} and m.module='email_marketing'`;
  if (!row || (job && !row.enabled)) throw new SendingPaused();
  const settings = row?.transport
    ? smtpInput.parse(JSON.parse(decryptSecret(row.transport)))
    : await smtpSettings(org);
  if (
    !settings?.enabled ||
    !settings.fromEmail ||
    from.fromEmail !== settings.fromEmail ||
    (job && row.from_email !== from.fromEmail)
  )
    throw new MarketingError("Revise o remetente e a ativação do SMTP.");
  const password =
    typeof settings.password === "string"
      ? settings.password
      : settings.password
        ? decryptSecret(settings.password)
        : "";
  const baseUrl = new URL(getEnv().APP_BASE_URL).origin;
  const url = job ? baseUrl + "/api/email-marketing/t/" + job.token : baseUrl + "/email-marketing";
  const message = renderEmail(content.blocks, {
    name: to.name,
    sender: from.sender,
    company: from.sender,
    preheader: content.preheader,
    baseUrl,
    unsubscribeUrl: url,
    preferencesUrl: url,
    trackingPixel: job ? url + "?open=1" : undefined,
    track: job ? (_, n) => url + "?link=" + n : undefined,
  });
  const { default: nodemailer } = await import("nodemailer");
  if (!(await sendingAllowed(org, job?.id))) throw new SendingPaused();
  const transporter = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.security === "tls",
    requireTLS: settings.security === "starttls",
    tls: { minVersion: "TLSv1.2" },
    auth: settings.username ? { user: settings.username, pass: password } : undefined,
    disableFileAccess: true,
    disableUrlAccess: true,
    connectionTimeout: 6000,
    greetingTimeout: 6000,
    socketTimeout: 15000,
  });
  try {
    const result = await transporter.sendMail({
      ...message,
      from: { name: from.sender, address: from.fromEmail },
      to: to.email,
      replyTo: from.replyTo || undefined,
      subject:
        (job ? "" : "[TESTE] ") + personalize(content.subject, to.name, from.sender).replace(/[\r\n]/g, " "),
      ...(job
        ? {
            messageId: "<" + job.id + "@" + from.fromEmail.split("@")[1] + ">",
            headers: {
              "List-Unsubscribe": "<" + url + ">",
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              "X-WordPane-Delivery": job.id,
            },
          }
        : {}),
    });
    return result.accepted.length > 0;
  } finally {
    transporter.close();
  }
}
