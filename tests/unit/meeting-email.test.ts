import { beforeEach, expect, it, vi } from "vitest";
import { sendMeetingEmail, type MeetingEmail } from "@/server/agenda/meeting-email";

const { sql, branding, readLogo, sendMail, close, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn(), close = vi.fn();
  return {
    sql: vi.fn(), branding: vi.fn(), readLogo: vi.fn(), sendMail, close,
    createTransport: vi.fn(() => ({ sendMail, close })),
  };
});
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/server/branding", () => ({ getBranding: branding }));
vi.mock("@/server/branding-assets", () => ({ readBrandingAsset: readLogo }));
vi.mock("@/server/proposals/logo", () => ({ logoPng: (bytes: Buffer) => bytes }));
vi.mock("nodemailer", () => ({ default: { createTransport } }));

it("interrompe um envio desatualizado depois de preparar o MIME",async()=>{
  await expect(sendMeetingEmail(fixture,async()=>false)).rejects.toMatchObject({code:"changed"});
  expect(sendMail).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});
const fixture: MeetingEmail = {
  org: "empresa", bookingId: "reserva", to: "ana@example.com", name: "Ana <A>",
  start: new Date("2026-12-04T01:30:00Z"), timezone: "America/Sao_Paulo", minutes: 30,
  title: "Demonstração", host: "Thiago", kind: "confirmed", sequence: 0, includeIcs: true,
  meetingLink: "https://meet.google.com/abc", description: "Traga as dúvidas.",
  confirmUrl: "https://agenda.test/?a=sim&k=123", cancelUrl: "https://agenda.test/?a=nao&k=456",
  rescheduleUrl: "https://agenda.test/?a=mudar&k=789",
};
const sender = { enabled: true, fromEmail: "crm@example.com", host: "smtp.test", port: 587, security: "starttls" };
const brand = { name: "Empresa <A>", accent: "#0d5bff", managed: true, logo: "logo.png" };
beforeEach(() => {
  vi.clearAllMocks();
  sql.mockResolvedValue([sender]);
  branding.mockResolvedValue(brand);
  readLogo.mockResolvedValue(Buffer.from("logo"));
  sendMail.mockResolvedValue({ accepted: [fixture.to.toUpperCase()] });
});

it("usa o SMTP e a identidade da empresa, horário local e convite MIME com datas em UTC", async () => {
  await sendMeetingEmail(fixture);
  expect(sql).toHaveBeenCalledWith(expect.anything(), fixture.org);
  expect(branding).toHaveBeenCalledWith(fixture.org);
  expect(readLogo).toHaveBeenCalledWith(fixture.org, brand, "logo");
  expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({
    host: sender.host, requireTLS: true, disableFileAccess: true, disableUrlAccess: true,
  }));
  expect(close).toHaveBeenCalledTimes(1);
  const message = sendMail.mock.calls[0]![0];
  expect(message.from).toEqual({ name: brand.name, address: sender.fromEmail });
  expect(message.subject).toContain("Reunião confirmada");
  for (const part of ["quinta-feira", "3 de dezembro de 2026", "22:30 às 23:00", "30 min", "Thiago", "Demonstração",
    "Confirmar presença", "Reagendar reunião", "Cancelar reunião", "Entrar na reunião", "Traga as dúvidas."]) {
    expect(message.text).toContain(part);
    expect(message.html).toContain(part);
  }
  for (const part of ["Empresa &lt;A&gt;", "Ana &lt;A&gt;", "?a=sim&amp;k=123", "cid:marca-agenda", "#0d5bff"]) {
    expect(message.html).toContain(part);
  }
  for (const part of ["METHOD:REQUEST", "DTSTART:20261204T013000Z", "DTEND:20261204T020000Z", "SEQUENCE:0",
    "ORGANIZER:mailto:crm@example.com", "ATTENDEE;RSVP=FALSE:mailto:ana@example.com", "STATUS:CONFIRMED"]) {
    expect(message.icalEvent.content).toContain(part);
  }
  expect(message.icalEvent.content).not.toContain("agenda.test");
  const mail = await vi.importActual<typeof import("nodemailer")>("nodemailer");
  const local = mail.default.createTransport({ streamTransport: true, buffer: true });
  const mime = (await local.sendMail(message)).message.toString();
  expect(mime).toMatch(/Content-Type: text\/calendar;[^\r\n]*method=REQUEST/i);
  expect(mime).toContain("reuniao.ics");
  expect(mime).toContain("Content-ID: <marca-agenda>");
});

it("usa o nome da empresa quando a marca é padrão e mostra a virada do dia no fuso do cliente", async () => {
  branding.mockResolvedValueOnce({ managed: false, name: "WordPane CRM", accent: "#00d164" });
  sql.mockResolvedValueOnce([sender]).mockResolvedValueOnce([{ name: "Loja de testes" }]);
  await sendMeetingEmail({ ...fixture, start: new Date("2026-12-04T02:45:00Z") });
  const [message] = sendMail.mock.calls[0]!;
  expect(message.from.name).toBe("Loja de testes");
  expect(message.text).toContain("Fuso horário · São Paulo");
  expect(message.text).toContain("23:45 às 00:15 de sexta-feira, 4 de dezembro de 2026");
  expect(readLogo).not.toHaveBeenCalled();
});

it("reutiliza o UID no reagendamento e no cancelamento, sem publicar links cancelados nem outro convite no lembrete", async () => {
  await sendMeetingEmail(fixture);
  const changed = { ...fixture, start: new Date("2026-12-05T01:30Z"), sequence: 1 };
  await sendMeetingEmail({ ...changed, kind: "rescheduled" });
  await sendMeetingEmail({ ...changed, kind: "cancelled", sequence: 2 });
  await sendMeetingEmail({ ...changed, kind: "reminder" });
  await sendMeetingEmail({ ...changed, includeIcs: false });
  await sendMeetingEmail({ ...fixture, org: "outra" });
  const [first, moved, cancelled, reminder, without, other] = sendMail.mock.calls.map(call => call[0]);
  const uid = first.icalEvent.content.match(/UID:[^\r]+/)[0];
  expect(moved.icalEvent.content).toContain(uid);
  expect(moved.icalEvent.content).toContain("SEQUENCE:1");
  expect(moved.icalEvent.content).toContain("DTSTART:20261205T013000Z");
  expect(cancelled.icalEvent.content).toContain(uid);
  expect(cancelled.icalEvent.content).toContain("SEQUENCE:2");
  expect(cancelled.icalEvent.content).toContain("STATUS:CANCELLED");
  expect(cancelled.icalEvent.method).toBe("CANCEL");
  expect(JSON.stringify(cancelled)).not.toContain("https://");
  expect(reminder.icalEvent).toBeUndefined();
  expect(reminder.text).toContain("Lembrete");
  expect(without.icalEvent).toBeUndefined();
  expect(other.icalEvent.content).not.toContain(uid);
});

it("escapa campos do convite, dobra em 75 octetos, ignora link inseguro e tolera falha no logotipo", async () => {
  readLogo.mockRejectedValueOnce(new Error("asset"));
  await sendMeetingEmail({ ...fixture, meetingLink: "javascript:foo", cancelUrl: "https://a:b@host.test",
    title: "A\r\nBcc: outro", description: "ç".repeat(250) + ",;\\\r\nEND:VEVENT\r\n<script>" });
  const message = sendMail.mock.calls[0]![0];
  expect(message.subject).not.toMatch(/[\r\n]/);
  expect(message.html).not.toMatch(/<script>|javascript:|cid:marca-agenda|Cancelar reunião/);
  const content = message.icalEvent.content;
  expect(content.split("\r\nEND:VEVENT")).toHaveLength(2);
  expect(content.split("\r\n").every((s: string) => Buffer.byteLength(s) <= 75)).toBe(true);
  expect(content.replaceAll("\r\n ", "")).toContain("ç".repeat(250) + "\\,\\;\\\\\\nEND:VEVENT");
});

it("exige SMTP ativo, um único e-mail válido, fuso válido e aceite explícito, sem vazar erro SMTP", async () => {
  await expect(sendMeetingEmail({ ...fixture, to: "a@test.com,b@test.com" })).rejects.toMatchObject({ code: "invalid" });
  await expect(sendMeetingEmail({ ...fixture, timezone: "fuso inválido" })).rejects.toMatchObject({ code: "invalid" });
  sql.mockResolvedValueOnce([{ ...sender, enabled: false }]);
  await expect(sendMeetingEmail(fixture)).rejects.toMatchObject({ code: "unavailable" });
  expect(sendMail).not.toHaveBeenCalled();
  sendMail.mockResolvedValueOnce({ accepted: ["outro@test.com"] });
  await expect(sendMeetingEmail(fixture)).rejects.toMatchObject({ code: "rejected" });
  sendMail.mockRejectedValueOnce({ responseCode: 550 });
  await expect(sendMeetingEmail(fixture)).rejects.toMatchObject({ code: "rejected" });
  sendMail.mockRejectedValueOnce(new Error("smtp segredo"));
  await expect(sendMeetingEmail(fixture)).rejects.toMatchObject({ code: "uncertain", message: expect.not.stringContaining("segredo") });
  expect(close).toHaveBeenCalledTimes(3);
});
