import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { NoticeList } from "@/components/bookings/meeting-history";
import { meetingHref, meetingProgress, type MeetingHistory } from "@/lib/meeting-progress";
import { planningRows } from "@/components/my-day/planning";
import { noticeGuidance } from "@/server/agenda/meeting-progress";

const meeting: MeetingHistory = {
  id: "bk_1", title: "Alinhamento", timezone: "America/Sao_Paulo", confirmed: false, writable: true,
  status: "agendada", start: Date.parse("2026-12-04T01:30:00Z"), end: Date.parse("2026-12-04T02:00:00Z"),
  day: "2026-12-03", notices: [],
};

it("distingue a confirmação antecipada do comparecimento, inclusive depois do horário", () => {
  expect(meetingProgress(meeting, meeting.start - 1)).toBe("Aguardando confirmação");
  const confirmed = { ...meeting, confirmed: true };
  expect(meetingProgress(confirmed, meeting.start - 1)).toBe("Presença confirmada");
  expect(meetingProgress(confirmed, meeting.start)).toBe("No horário da reunião");
  expect(meetingProgress(confirmed, meeting.end)).toBe("Desfecho pendente");
  expect(meetingProgress({ ...confirmed, status: "no_show" }, meeting.end)).toBe("Não compareceu");
  expect(meetingProgress({ ...confirmed, status: "realizada" }, meeting.end)).toBe("Realizada");
  expect(meetingProgress({ ...confirmed, status: "cancelada" }, meeting.start)).toBe("Cancelada");
});

it("exibe o horário local, diferencia o histórico anterior e não presume envio incerto", () => {
  const event = { start: meeting.start, updated: meeting.start, minutes: 0 };
  const html = renderToStaticMarkup(createElement(NoticeList, { meeting: { ...meeting, notices: [
    { ...event, kind: "confirmed", channel: "email", status: "uncertain", guidance: noticeGuidance("uncertain", "interrupted") },
    { ...event, kind: "attended", channel: "pipeline", status: "sent" },
    { ...event, kind: "reminder", channel: "legacy", status: "sent", minutes: 60, start: 0, updated: null },
  ] } }));
  for (const text of ["E-mail", "Sem confirmação de envio", "interrompido", "22:30", "Concluído", "Registro anterior", "Horário anterior", "1 h antes"]) {
    expect(html).toContain(text);
  }
});

it("traduz somente motivos permitidos e nunca repassa detalhes técnicos ou dados do destinatário", () => {
  expect(noticeGuidance("skipped", "smtp_disabled")).toContain("SMTP");
  expect(noticeGuidance("failed", "rejected")).toContain("recusou");
  expect(noticeGuidance("skipped", "no_subscription")).toContain("Meu perfil");
  expect(noticeGuidance("skipped", "missing_email")).toContain("sem e-mail");
  expect(noticeGuidance("uncertain", "x@example.invalid")).not.toContain("@");
  expect(noticeGuidance("failed", "rejected x@example.invalid")).toBeUndefined();
  expect(noticeGuidance("failed", "__proto__")).toBeUndefined();
  expect(noticeGuidance("sent", "missing_email")).toBeUndefined();
});

it("mantém os atalhos de Meu dia para a reunião específica e a conversa de origem", () => {
  const agendaHref = meetingHref(meeting.id, meeting.day);
  const rows = planningRows({ today: meeting.day, agenda: true, items: [{
    id: meeting.id, kind: "Minha reunião", title: meeting.title, detail: "Presença confirmada", time: "22:30",
    href: "/inbox?conversation=cv", day: meeting.day, meeting: { agendaHref, status: "Presença confirmada" },
  }] });
  const html = renderToStaticMarkup(createElement("ol", {}, ...rows));
  expect(html).toContain("reuniao=bk_1");
  expect(html).toContain("/inbox?conversation=cv");
  expect(html).toContain("Confirmada");
});
