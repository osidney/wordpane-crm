import { createHash } from "node:crypto";
import { z } from "zod";
import { isWordPaneName } from "@/lib/brand";
import { resolveAccentSet, type Branding } from "@/lib/branding";
import { getSql } from "@/lib/db";
import { isValidTimeZone } from "@/lib/time/slots";
import { getBranding } from "@/server/branding";
import { readBrandingAsset } from "@/server/branding-assets";
import { openSmtpTransport, smtpSettings } from "@/server/mail/smtp";

export type MeetingEmail = {
  org: string;
  to: string;
  name: string;
  bookingId: string;
  title: string;
  host: string;
  start: Date;
  minutes: number;
  timezone: string;
  meetingLink: string | null;
  kind: "confirmed" | "rescheduled" | "cancelled" | "reminder";
  sequence: number;
  includeIcs: boolean;
  confirmUrl?: string;
  cancelUrl?: string;
  rescheduleUrl?: string;
  description?: string;
};

const errors = {
  changed: "Os dados da reunião ou do contato mudaram.",
  invalid: "Os dados do convite são inválidos.",
  unavailable: "O envio de e-mails da empresa está indisponível.",
  rejected: "O servidor recusou o envio do convite.",
  uncertain: "O servidor não confirmou o envio do convite.",
};
export class MeetingEmailError extends Error {
  constructor(readonly code: keyof typeof errors) {
    super(errors[code]);
    this.name = "MeetingEmailError";
  }
}

const headers = {
  confirmed: "Reunião confirmada",
  rescheduled: "Reunião reagendada",
  cancelled: "Reunião cancelada",
  reminder: "Lembrete de reunião",
};

const email = z.email().max(254);
const singleLine = (value: string) => value.replace(/\s+/g, " ").trim();
const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

function safeLink(value?: string | null) {
  if (!value || /[\r\n]/.test(value)) return;
  try {
    const url = new URL(value);
    if (url.username || url.password) return;
    if (url.protocol === "https:" ||
      (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))) return url.href;
  } catch {
    // Sem link válido, o cliente ainda recebe os dados da reserva.
  }
}

async function meetingBrand(org: string) {
  const branding = await getBranding(org);
  if (!branding.managed && isWordPaneName(branding.name)) {
    const [row] = await getSql()<{ name: string }[]>`select name from organization where id=${org}`;
    if (row?.name.trim()) return { ...branding, name: row.name.trim() };
  }
  return branding;
}

async function meetingLogo(org: string, brand: Branding) {
  const key = brand.logo ? "logo" : brand.favicon ? "favicon" : null;
  if (!key) return;
  try {
    const { logoPng } = await import("@/server/proposals/logo");
    return await logoPng(await readBrandingAsset(org, brand, key));
  } catch {
    // O nome da empresa identifica a mensagem mesmo se a imagem estiver indisponível.
    return;
  }
}

const utc = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const icsText = (value: string) =>
  value.replace(/([\\,;])/g, "\\$1").replace(/\r\n?|\n/g, "\\n");

// iCalendar limita cada linha a 75 octetos, contando o espaço de continuação.
function foldLine(line: string) {
  let result = "";
  let length = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (length + bytes > 75) {
      result += "\r\n ";
      length = 1;
    }
    result += char;
    length += bytes;
  }
  return result;
}

function calendarEvent(input: MeetingEmail, from: string, end: Date, link?: string) {
  if (!input.includeIcs || input.kind === "reminder") return;
  const cancelled = input.kind === "cancelled";
  const method = cancelled ? "CANCEL" : "REQUEST";
  // O UID independe de data, assunto e remetente. Uma mudança atualiza o mesmo evento.
  const uid = createHash("sha256").update(JSON.stringify([input.org, input.bookingId])).digest("base64url");
  const description = [input.host, input.description, link].filter(Boolean).join("\n");
  const content = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CRM//Agenda//PT-BR", "METHOD:" + method,
    "BEGIN:VEVENT", "UID:" + uid + "@agenda", "SEQUENCE:" + input.sequence,
    "DTSTAMP:" + utc(new Date()), "DTSTART:" + utc(input.start), "DTEND:" + utc(end),
    "SUMMARY:" + icsText(input.title), "DESCRIPTION:" + icsText(description),
    "ORGANIZER:mailto:" + from, "ATTENDEE;RSVP=FALSE:mailto:" + input.to,
    "STATUS:" + (cancelled ? "CANCELLED" : "CONFIRMED"),
    ...(link ? ["URL:" + link, "LOCATION:" + icsText(link)] : []),
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(foldLine).join("\r\n");
  return { filename: "reuniao.ics", method, content };
}

function renderMeeting(input: MeetingEmail, brand: Branding, withLogo: boolean, from: string) {
  const cancelled = input.kind === "cancelled";
  const end = new Date(input.start.getTime() + input.minutes * 60_000);
  const link = cancelled ? undefined : safeLink(input.meetingLink);
  const heading = headers[input.kind];
  const subject = heading + " · " + input.title + " · " + brand.name;
  const greeting = input.name ? "Olá, " + input.name + "!" : "Olá!";
  const calendar = new Intl.DateTimeFormat("pt-BR", { timeZone: input.timezone, dateStyle: "full" });
  const date = calendar.format(input.start);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: input.timezone, hour: "2-digit", minute: "2-digit" });
  const endDay = calendar.format(end) === date ? "" : " de " + calendar.format(end);
  const range = time.format(input.start) + " às " + time.format(end) + endDay + " · " + input.minutes + " min";
  const actions: [string, string | undefined][] = cancelled ? [] : [
    ["Entrar na reunião", link],
    ["Confirmar presença", safeLink(input.confirmUrl)],
    ["Reagendar reunião", safeLink(input.rescheduleUrl)],
    ["Cancelar reunião", safeLink(input.cancelUrl)],
  ];
  const { accent, tint, fg, text: ink } = resolveAccentSet(brand.accent);
  const zone = input.timezone === "America/Sao_Paulo" ? "São Paulo" : input.timezone.split("/").at(-1)!.replaceAll("_", " ");
  const details = [date, range, "Fuso horário · " + zone, "Com " + input.host];
  const text = [brand.name, greeting, heading, input.title, ...details, input.description,
    ...actions.map(([label, url]) => url && label + " — " + url),
  ].filter(Boolean).join("\n");
  const buttons = actions.map(([label, url]) => url ?
    `<a href="${escape(url)}" style="display:inline-block;margin:8px 6px 0 0;padding:12px 16px;border-radius:9px;font-weight:bold;text-decoration:none;background:${url === link ? accent : tint};color:${url === link ? fg : ink}">${label}</a>` : "").join("");
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;background:#f2f5f4;color:#192622;font:15px/1.55 Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:560px;border:1px solid #dce7e2;border-top:5px solid ${accent};border-radius:16px">
<tr><td style="padding:24px 24px 0;color:${ink};font-weight:bold">
${withLogo ? '<img src="cid:marca-agenda" alt="" height="36" style="max-width:165px;vertical-align:middle;margin-right:12px">' : ""}${escape(brand.name)}
</td></tr>
<tr><td style="padding:20px 24px 24px">
<h1 style="font-size:25px;line-height:1.2;margin:0 0 16px">${heading}</h1>
<p style="margin:0 0 12px">${escape(greeting)}</p>
<div style="border-radius:10px;padding:16px;background:${tint}">
<strong style="display:block;font-size:17px;color:${ink};margin-bottom:6px">${escape(input.title)}</strong>
${details.map(escape).join("<br>")}
</div>
${input.description ? "<p>" + escape(input.description).replace(/\r\n?|\n/g, "<br>") + "</p>" : ""}
${buttons ? '<div style="padding-top:10px">' + buttons + "</div>" : ""}
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html, icalEvent: calendarEvent(input, from, end, link) };
}

export async function sendMeetingEmail(input: MeetingEmail, stillCurrent?: () => Promise<boolean>): Promise<void> {
  const to = input.to.trim();
  if (!input.org || !input.bookingId || !email.safeParse(to).success ||
    !Number.isFinite(input.start.getTime()) || !Number.isInteger(input.minutes) || input.minutes < 1 ||
    !input.timezone || !isValidTimeZone(input.timezone) ||
    !Number.isSafeInteger(input.sequence) || input.sequence < 0 || input.sequence > 2147483647)
    throw new MeetingEmailError("invalid");

  const settings = await smtpSettings(input.org);
  if (!settings?.enabled || !email.safeParse(settings.fromEmail).success ||
      (settings.replyTo && !email.safeParse(settings.replyTo).success) ||
      (settings.username && !settings.password)) throw new MeetingEmailError("unavailable");
  const brand = await meetingBrand(input.org);
  const sender = singleLine(brand.name);
  const logo = await meetingLogo(input.org, brand);
  const content = renderMeeting({
    ...input, to, title: singleLine(input.title) || "Reunião", name: singleLine(input.name),
    host: singleLine(input.host) || sender,
  }, { ...brand, name: sender }, !!logo, settings.fromEmail);
  const transport = await openSmtpTransport(settings).catch(() => { throw new MeetingEmailError("unavailable"); });
  try {
    if (stillCurrent && !await stillCurrent()) throw new MeetingEmailError("changed");
    const result = await transport.sendMail({
      ...content, from: { name: sender, address: settings.fromEmail }, to,
      replyTo: settings.replyTo || undefined,
      attachments: logo ? [{ filename: "marca.png", contentType: "image/png", content: logo, cid: "marca-agenda" }] : [],
    });
    if (!result.accepted.some(address => address.toLowerCase() === to.toLowerCase()))
      throw new MeetingEmailError("rejected");
  } catch (error) {
    if (error instanceof MeetingEmailError) throw error;
    const code = Number((error as {responseCode?: number} | null)?.responseCode);
    throw new MeetingEmailError(code >= 400 && code < 600 ? "rejected" : "uncertain");
  } finally {
    transport.close();
  }
}
