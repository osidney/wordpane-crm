import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MeetingConfirmationPreview, MeetingNoticesCard } from "@/components/settings/meeting-notices";
import type { SessionContext } from "@/lib/auth/session";
import {
  DEFAULT_MEETING_NOTICES, meetingNoticesSchema, normalizeMeetingNotices,
} from "@/lib/meeting-notices";
import { DEFAULT_CALENDAR_SETTINGS } from "@/server/agenda/settings";
import { GET, PUT } from "@/server/http/calendar-settings";

const db = vi.hoisted(() => ({
  read: vi.fn(), stages: vi.fn(), smtp: vi.fn(), insert: vi.fn(), update: vi.fn(),
}));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));
vi.mock("@/server/mail/smtp", () => ({ smtpEnabled: db.smtp }));
vi.mock("@/lib/db", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/db")>(),
  getDb: () => ({
    select() { return this; }, from() { return this; }, where() { return this; }, limit: db.read,
    insert() { return this; }, values: db.insert, onConflictDoUpdate: db.update,
  }),
  getSql: () => db.stages,
}));

const owner: SessionContext = { userId: "user", organizationId: "company", role: "owner" };
const calendarOnly: SessionContext = {
  ...owner, role: "admin", access: {
    memberId: "member", confidential: false,
    policy: { scope: "all", triage: true, modules: { calendar: "operate", settings: "operate" }, actions: [] },
  },
};
const endpoint = "http://localhost/api/calendar/settings?include=notices";
const save = (payload: unknown, session = owner) => PUT(session, new Request(endpoint, {
  method: "PUT", body: JSON.stringify(payload),
}));
const stages = [
  { id: "first", position: 1, name: "Contato", funnelId: "a", funnelName: "Principal" },
  { id: "second", position: 2, name: "Proposta", funnelId: "a", funnelName: "Principal" },
  { id: "other", position: 3, name: "Venda", funnelId: "b", funnelName: "Extra" },
];
const notices = { confirmedStage: "first", email: false };
const settings = { ...DEFAULT_CALENDAR_SETTINGS, googleVisibility: "busy" as const, meetingNotices: notices };
const noticeProps = {
  notices, settings, options: { smtpEnabled: false, canConfigureSmtp: true, stages },
  minutes: [60], onChange: vi.fn(), onMinutes: vi.fn(),
};

beforeEach(() => {
  vi.resetAllMocks();
  db.read.mockResolvedValue([{ ...DEFAULT_CALENDAR_SETTINGS, meetingNotices: { email: false, confirmedStage: "first" } }]);
  db.stages.mockResolvedValue(stages);
  db.smtp.mockResolvedValue(true);
  db.insert.mockReturnThis();
});

describe("Confirmações e lembretes da Agenda", () => {
  it("aplica os padrões a registros anteriores sem apagar preferências válidas", () => {
    expect(normalizeMeetingNotices({})).toEqual(DEFAULT_MEETING_NOTICES);
    expect(normalizeMeetingNotices({ email: false, chat: false, message: "\n", unknown: 3 }))
      .toEqual({ ...DEFAULT_MEETING_NOTICES, email: false, chat: false });
    expect(meetingNoticesSchema.parse({ message: "  Até lá!  " }).message).toBe("Até lá!");
  });
  it.each(["a\nb", "a\rb", "\u202e", "x".repeat(181), "{nome}", "https://test.invalid", "www.x.com", "falso.com"])
    ("rejeita instruções ou links na mensagem adicional", async message => {
      expect((await save({ meetingNotices: { message } })).status).toBe(422);
      expect(db.insert).not.toHaveBeenCalled();
    });
  it("rejeita campos extras, flags em texto e horários fora dos limites", async () => {
    for (const body of [
      { meetingNotices: { unknown: true } }, { meetingNotices: { email: "false" } },
      { reminderMinutes: [0] }, { reminderMinutes: [10081] }, { reminderMinutes: [1, 2, 3, 4, 5, 6] },
    ]) expect((await save(body)).status).toBe(422);
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("persiste alterações parciais sem reativar o e-mail e elimina horários duplicados", async () => {
    const response = await save({ meetingNotices: { message: " Até logo ", buttons: false }, reminderMinutes: [60, 60, 30] });
    expect(response.status).toBe(200);
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({
      organizationId: "company", reminderMinutes: [60, 30],
      meetingNotices: { ...DEFAULT_MEETING_NOTICES, message: "Até logo", email: false, buttons: false, confirmedStage: "first" },
    }));
    expect(db.stages).not.toHaveBeenCalled();
    expect(db.update).toHaveBeenCalledOnce();
    await save({ slotMinutes: 45 });
    expect(db.update.mock.calls[1]?.[0].set.meetingNotices).toBeUndefined();
    expect(db.update.mock.calls[1]?.[0].set.reminderMinutes).toBeUndefined();
  });
  it("valida a etapa de comparecimento com a confirmação existente e rejeita recuo ou outro funil", async () => {
    for (const patch of [
      { attendedStage: "missing" }, { attendedStage: "other" }, { attendedStage: "first" },
      { confirmedStage: "second", attendedStage: "first" },
    ]) expect((await save({ meetingNotices: patch })).status).toBe(422);
    expect(db.insert).not.toHaveBeenCalled();
    expect((await save({ meetingNotices: { confirmedStage: "first", attendedStage: "second" } })).status).toBe(200);
    expect(db.stages).toHaveBeenCalledWith(expect.anything(), "company");
    expect(db.stages.mock.calls[0]?.[0].join("")).toContain("s.kind='open'");
  });
  it("separa permissão de configurar canais e de alterar o funil", async () => {
    const member = { ...owner, role: "member" };
    expect((await save({ meetingNotices: { chat: false } }, member)).status).toBe(403);
    expect((await save({ reminderMinutes: [60] }, member)).status).toBe(403);
    const denied = await (await GET(member, new Request(endpoint))).json();
    expect(denied.noticeOptions).toBeUndefined();
    expect(denied.settings.meetingNotices).toBeUndefined();
    expect(db.smtp).not.toHaveBeenCalled();
    expect((await save({ meetingNotices: { confirmedStage: "" } }, calendarOnly)).status).toBe(403);
    const saved = await save({ meetingNotices: { notifyTeam: false } }, calendarOnly);
    expect(saved.status).toBe(200);
    expect((await saved.json()).settings.meetingNotices.confirmedStage).toBeUndefined();
    const result = await (await GET(calendarOnly, new Request(endpoint))).json();
    expect(result.noticeOptions).toEqual({ smtpEnabled: true, canConfigureSmtp: false, stages: null });
    expect(db.stages).not.toHaveBeenCalled();
    const data = await (await GET(owner, new Request(endpoint))).json();
    expect(data.noticeOptions).toEqual({ smtpEnabled: true, canConfigureSmtp: true, stages });
    expect(db.smtp).toHaveBeenCalledWith("company");
  });
  it("mostra na criação manual somente os canais de envio ativos, sem detalhes de configuração", async () => {
    db.read.mockResolvedValue([{ ...DEFAULT_CALENDAR_SETTINGS, meetingNotices: { chat: true, email: true, buttons: false } }]);
    db.smtp.mockResolvedValue(false);
    const delivery = new Request("http://localhost/api/calendar/settings?include=delivery");
    const result = await (await GET({ ...owner, role: "member" }, delivery)).json();
    expect(result.delivery).toEqual({ chat: true, email: false, buttons: false });
    expect(result.settings.meetingNotices).toBeUndefined();
    expect(result.noticeOptions).toBeUndefined();
    expect(db.stages).not.toHaveBeenCalled();
  });
  it("mantém a âncora de lembretes e a configuração de canais na aba de confirmações", () => {
    const html = renderToStaticMarkup(createElement(MeetingNoticesCard, { ...noticeProps, tab: "confirmations" }));
    expect(html).toContain('id="lembretes"');
    expect(html).toContain("Confirmação da reunião");
    expect(html).toContain("Lembretes ao cliente");
    expect(html).toContain("Prévia da confirmação");
    expect(html).toContain("/settings/smtp");
    expect(html).toContain("Uazapi");
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('id="notice-attended"');
  });
  it("limita o segundo seletor às etapas posteriores do mesmo funil e mostra o fluxo resultante", () => {
    const html = renderToStaticMarkup(createElement(MeetingNoticesCard, { ...noticeProps, tab: "team" }));
    expect(html).toContain("/perfil");
    expect(html).toContain("Avançar para Contato · Principal");
    const lastSelect = html.split('id="notice-attended"')[1]?.split("</select>")[0];
    expect(lastSelect).toContain("Proposta");
    expect(lastSelect).not.toContain("Contato");
    expect(lastSelect).not.toContain("Venda");
  });
  it("não revela etapas ou links administrativos sem permissão", () => {
    const options = { smtpEnabled: true, canConfigureSmtp: false, stages: null };
    for (const tab of ["team", "confirmations"] as const) {
      const html = renderToStaticMarkup(createElement(MeetingNoticesCard, { ...noticeProps, options, tab }));
      expect(html).not.toMatch(/notice-attended|notice-confirmed|Etapa indisponível|Avançar para|\/settings\/smtp/);
    }
  });
  it("usa o horário da simulação, a duração e os recursos de envio ativos na prévia", () => {
    const sample = (smtpEnabled: boolean, chat: boolean, meetingLink: string | null) =>
      renderToStaticMarkup(createElement(MeetingConfirmationPreview, {
        settings: { ...settings, slotMinutes: 45, meetingLink, meetingNotices: { chat, email: true, message: "Até lá!" } },
        smtpEnabled, instant: "2027-01-04T13:00:00.000Z",
      }));
    expect(sample(false, true, null)).not.toMatch(/Entrar na reunião|Também enviamos/);
    const whatsapp = sample(true, true, "https://example.com/privado");
    expect(whatsapp).toContain("10:00 às 10:45 · Brasília");
    expect(whatsapp).toContain("Entrar na reunião");
    expect(whatsapp).toContain("Também enviamos");
    expect(whatsapp).not.toContain("privado");
    expect(sample(false, false, null)).toContain("Ative o SMTP");
    expect(sample(true, false, null)).toContain("reuniao.ics");
    expect(sample(true, false, null)).toContain("Até lá!");
  });
});
