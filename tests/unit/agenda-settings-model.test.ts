import { describe, expect, it } from "vitest";
import { agendaPatch, validRoomLink, type AgendaSettings } from "@/components/settings/agenda-settings-model";
import { DEFAULT_MEETING_NOTICES } from "@/lib/meeting-notices";

const monday = [{ start: "08:00", end: "12:00" }];
const initial: AgendaSettings = {
  timezone: "America/Sao_Paulo", weeklyHours: { mon: monday, tue: monday },
  slotMinutes: 30, bufferMinutes: 5, minNoticeHours: 2, maxDaysAhead: 14,
  connector: "enlace-fijo", meetingLink: null, googleVisibility: "busy",
  meetingNotices: DEFAULT_MEETING_NOTICES, reminderMinutes: [60, 15],
};
const access = { stages: null, smtpEnabled: true, canConfigureSmtp: false };

describe("Rascunho das configurações da Agenda", () => {
  it("reativar um dia ou lembrete não deve criar uma alteração falsa", () => {
    expect(agendaPatch(initial, { ...initial, reminderMinutes: [15, 60],
      weeklyHours: { tue: monday, mon: monday, sun: [] }, meetingLink: " " }, access)).toEqual({});
  });

  it("mantém edições de várias abas no mesmo envio e omite as preferências restritas", () => {
    const draft = { ...initial, slotMinutes: 45,
      meetingNotices: { ...initial.meetingNotices, askEmail: true, confirmedStage: "s1" } };
    expect(agendaPatch(initial, draft, access)).toEqual({ slotMinutes: 45, meetingNotices: { askEmail: true } });
    expect(agendaPatch(initial, draft, { ...access, stages: [] })).toEqual({
      slotMinutes: 45, meetingNotices: { askEmail: true, confirmedStage: "s1" },
    });
    expect(agendaPatch(initial, draft, null)).toEqual({});
  });

  it("só altera opções da sala selecionada e aceita limpar o link fixo", () => {
    const withLink = { ...initial, meetingLink: "https://example.org/sala" };
    expect(agendaPatch(withLink, initial, access)).toEqual({ meetingLink: null });
    expect(agendaPatch(withLink, { ...initial, connector: "zoom", googleVisibility: "public" }, access))
      .toEqual({ connector: "zoom" });
  });

  it("aceita sala vazia e endereço web, recusando links incorretos", () => {
    expect(validRoomLink("")).toBe(true);
    expect(validRoomLink(" https://example.org/sala?id=1 ")).toBe(true);
    for (const text of ["abc", "https://", "javascript:alert(1)", "https://ex ample.org"]) {
      expect(validRoomLink(text)).toBe(false);
    }
  });
});
