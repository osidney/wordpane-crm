import { describe, expect, it } from "vitest";
import { bookingLinkButtons, maskedInviteAddress, meetingMessage } from "@/server/agenda/meeting-message";

const booking = {
  org: "org", bookingId: "teste", name: "Maria", host: "Equipe", title: "Reunião",
  start: new Date("2027-01-11T13:00:00Z"), minutes: 30, timezone: "America/Sao_Paulo",
  sequence: 0, includeIcs: true, meetingLink: "https://meet.example.com/meeting",
  confirmUrl: "https://agenda.example.com/confirmar", rescheduleUrl: "https://agenda.example.com/alterar",
  cancelUrl: "https://agenda.example.com/cancelar",
};

describe("Conteúdo das confirmações", () => {
  it("mantém o endereço mascarado e só anuncia o convite se o SMTP aceitou", () => {
    const input = { ...booking, kind: "confirmed" as const };
    const options = { buttons: true, reminderMinutes: 0 };
    expect(meetingMessage(input, options).text).not.toContain("Também enviamos");
    const msg = meetingMessage(input, { ...options, acceptedEmail: maskedInviteAddress("maria@example.org") });
    expect(msg.text).not.toContain("maria@example.org");
    expect(msg.buttons?.text).toContain("Também enviamos os detalhes para m***@example.org.");
    expect(msg.buttons?.text).toContain("10:00 (horário de Brasília)");
    expect(msg.buttons?.text).not.toMatch(/https?:/);
  });

  it.each([
    { minutes: 1440, actions: ["Confirmar presença", "Reagendar", "Cancelar reunião"] },
    { minutes: 60, actions: ["Entrar na reunião", "Confirmar presença", "Cancelar reunião"] },
    { minutes: 15, actions: ["Entrar na reunião"] },
  ])("prioriza ações adequadas a $minutes minutos do início", ({ minutes, actions }) => {
    const msg = meetingMessage({ ...booking, kind: "reminder" }, { buttons: true, reminderMinutes: minutes });
    expect(msg.buttons?.buttons.map(button => button.text)).toEqual(actions);
    expect(msg.buttons?.text).not.toMatch(/https?:/);
    expect(msg.text).toContain(booking.meetingLink);
  });

  it("retira as ações depois de um cancelamento", () => {
    const msg = meetingMessage({ ...booking, kind: "cancelled" }, { buttons: true, reminderMinutes: 0 });
    expect(msg.buttons).toBeUndefined();
    expect(msg.text).toContain("Reunião cancelada");
    expect(msg.text).not.toMatch(/https?:/);
  });

  it("oferece os horários no botão apenas quando o link gerado está no fim da mensagem", () => {
    const url = "https://agenda.example.com/horarios";
    const offer = bookingLinkButtons("Veja os horários disponíveis: " + url, url);
    expect(offer?.buttons).toMatchObject([{ text: "Ver horários", type: "URL", id: url }]);
    expect(offer?.text).not.toContain(url);
    expect(bookingLinkButtons("Veja os horários em outro endereço.", url)).toBeUndefined();
  });
});
