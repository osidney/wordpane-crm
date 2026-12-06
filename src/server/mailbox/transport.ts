import { lookup } from "node:dns/promises";
import { BlockList } from "node:net";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import type { MailboxSettings, MailAttachment } from "@/lib/mailbox";

export type Credentials = Pick<MailboxSettings, "imap" | "smtp">;
type Endpoint = Credentials[keyof Credentials];
const reserved = new BlockList();
for (const [subnet,bits] of [
  ["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],["169.254.0.0",16],
  ["172.16.0.0",12],["192.0.0.0",24],["192.0.2.0",24],["192.168.0.0",16],
  ["198.18.0.0",15],["198.51.100.0",24],["203.0.113.0",24],["224.0.0.0",3],
] as const) reserved.addSubnet(subnet,bits,"ipv4");
export class MailboxError extends Error {
  constructor(message: string, public status = 422) { super(message); }
}

async function address(endpoint: Endpoint) {
  const ips = await lookup(endpoint.host, { all: true, family: 4 });
  const simulator = process.env.WORDPANE_LOCAL_SIMULATOR === "1" && process.env.MAILBOX_LOCAL_TEST === "1"
    && endpoint.host === "wordpane-demo.uazapi.com";
  const ip = ips.find(ip => simulator || !reserved.check(ip.address, "ipv4"));
  if (!ip) throw new MailboxError("Use o domínio público do servidor de e-mail.");
  return ip.address;
}

export async function imapClient(config: Credentials["imap"]) {
  const client = new ImapFlow({
    host: await address(config), port: config.port, secure: config.port === 993,
    doSTARTTLS: config.port === 143, servername: config.host,
    auth: { user: config.username, pass: config.password }, logger: false,
    connectionTimeout: 6000, greetingTimeout: 6000, socketTimeout: 12000, disableAutoIdle: true,
    tls: { minVersion: "TLSv1.2", servername: config.host },
  });
  client.on("error", () => { /* Falhas solicitadas também encerram a operação pendente. */ });
  return client;
}

async function smtpClient(config: Credentials["smtp"]) {
  return nodemailer.createTransport({
    host: await address(config), port: config.port, secure: config.port === 465,
    requireTLS: config.port === 587, tls: { minVersion: "TLSv1.2", servername: config.host },
    auth: { user: config.username, pass: config.password }, connectionTimeout: 6000,
    greetingTimeout: 6000, socketTimeout: 12000, disableUrlAccess: true, disableFileAccess: true,
  });
}

export async function verifyMailbox(credentials: Credentials) {
  const client = await imapClient(credentials.imap);
  try {
    await client.connect();
    await client.status("INBOX", { messages: true });
  } finally { client.close(); }
  const transport = await smtpClient(credentials.smtp);
  try { await transport.verify(); }
  finally { transport.close(); }
}

export async function sendMailboxMail(config: Credentials["smtp"], input: {
  name: string; from: string; to: string[]; cc: string[]; bcc: string[]; subject: string;
  text: string; refs: string[]; id: string; attachments: MailAttachment[];
}) {
  const transport = await smtpClient(config);
  try {
    return await transport.sendMail({
      from: { name: input.name, address: input.from }, to: input.to, cc: input.cc, bcc: input.bcc,
      subject: input.subject, text: input.text, messageId: input.id,
      inReplyTo: input.refs.at(-1), references: input.refs,
      attachments: input.attachments.map(file => ({ filename: file.name, content: Buffer.from(file.data,"base64") })),
    });
  } finally { transport.close(); }
}
