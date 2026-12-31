import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgendaHours } from "@/components/settings/agenda-hours";
import { orderedRanges, suggestRange } from "@/components/settings/agenda-ranges";

describe("Disponibilidade da agenda", () => {
  const morning = { start: "08:00", end: "12:00" };

  it("aceita períodos contíguos, ordena sem alterar o original e permite fechar um dia", () => {
    const later = { start: "12:00", end: "14:30" };
    const original = [later, morning];
    expect(orderedRanges(original).ranges).toEqual([morning, later]);
    expect(original[0]).toBe(later);
    expect(orderedRanges([]).ranges).toEqual([]);
  });

  it("impede períodos inválidos ou sobrepostos antes de aplicar e copiar", () => {
    for (const start of ["", "09:00", "11:59", "13:00", "27:00"]) {
      const result = orderedRanges([morning, { start, end: "13:00" }]);
      expect(result.error).toBeTruthy();
      expect(result.ranges).toBeNull();
    }
  });

  it("sugere novos horários sem sobrepor o turno anterior nem passar da meia-noite", () => {
    expect(suggestRange([])).toEqual({ start: "09:00", end: "18:00" });
    expect(suggestRange([morning])).toEqual({ start: "13:00", end: "15:00" });
    expect(suggestRange([{ start: "20:00", end: "22:20" }, morning]))
      .toEqual({ start: "23:20", end: "23:59" });
    expect(suggestRange([{ start: "20:00", end: "23:59" }])).toEqual({ start: "", end: "" });
  });

  it("respeita dias fechados e valores personalizados já gravados no CRM", () => {
    const html = renderToStaticMarkup(createElement(AgendaHours, {
      settings: {
        weeklyHours: { mon: [morning] }, timezone: "Europe/Lisbon",
        slotMinutes: 42, bufferMinutes: 13, minNoticeHours: 17, maxDaysAhead: 26,
        connector: "enlace-fijo", meetingLink: null, googleVisibility: "busy",
      },
      patch: () => { throw Error("Não alterar os horários ao carregar"); },
    }));
    expect(html.match(/role="switch"/g)).toHaveLength(7);
    expect(html.match(/Fechado/g)).toHaveLength(6);
    expect(html).toContain("Editar segunda-feira das 08:00 às 12:00");
    expect(html).toContain("Copiar horários de segunda-feira");
    expect(html).not.toContain("Copiar horários de terça-feira");
    for (const value of ["Europe/Lisbon", 42, 13, 17, 26]) {
      expect(html).toContain('<option value="' + value + '" selected');
    }
  });
});
