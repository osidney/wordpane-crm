import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AgendaPanel } from "@/components/my-day/agenda-panel";
import { withGoogleAgenda, type PlannedItem } from "@/components/my-day/planning";
import type { AgendaEntry } from "@/server/agenda/events";
import type { GoogleAgendaResult } from "@/server/agenda/google-calendar";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const today = "2026-12-31";
const local: PlannedItem = {
  id: "crm", kind: "Minha reunião", day: today, time: "10:00", title: "Reunião do CRM",
  detail: "Equipe", href: "/agenda?vista=dia&data=" + today,
};
const busy: AgendaEntry = {
  id: "google-31", kind: "google", day: today, allDay: true, time: "", privateEvent: true,
  name: "Título privado", status: "Ocupado", description: "Descrição sensível",
  link: "https://private.invalid", owner: "Responsável oculto",
};
const free: AgendaEntry = {
  ...busy, id: "google-livre", allDay: false, time: "09:00", endTime: "09:45",
  name: "Plantão aberto", status: "Livre", privateEvent: false,
};

async function render(data: GoogleAgendaResult | null, teamView = false) {
  const stream = await renderToReadableStream(createElement(AgendaPanel, {
    items: [local], today, firstDay: today, teamView, agenda: !!data, refreshReturns: false,
    source: data ? Promise.resolve(data) : null,
  }));
  await stream.allReady;
  return new Response(stream).text();
}

describe("Google Agenda no Meu dia", () => {
  it("destaca o bloqueio de hoje mesmo com mais de cinco pendências e preserva a lista das métricas", () => {
    const prior = Array.from({ length: 6 }, (_, i) => ({ ...local, id: String(i), day: "2026-12-30", overdue: true }));
    const items = [...prior, local];
    const next = { ...busy, id: "google-01", day: "2027-01-01" };
    const result = withGoogleAgenda(items, [next, free, busy, { ...busy, kind: "meet" }], today);
    expect(result.map(r => r.id)).toEqual([busy.id, ...prior.map(r => r.id), free.id, local.id, next.id]);
    expect(items).toEqual([...prior, local]);
    expect(result[0]).not.toHaveProperty("overdue");
    expect(JSON.stringify(result)).not.toMatch(/privado|sensível|private.invalid|oculto/);
  });

  it("mostra a origem, os horários e o vínculo de leitura sem revelar detalhes privados", async () => {
    const html = await render({ entries: [busy, free], status: "ok" });
    expect(html).toContain("Minha agenda");
    expect(html).toContain("Dia inteiro");
    expect(html).toContain("Ocupado");
    expect(html).toContain("Detalhes ocultos");
    expect(html).toContain("Google Agenda");
    expect(html).toContain("09:00 até 09:45");
    expect(html).toContain("Livre");
    expect(html).toContain("Plantão aberto");
    expect(html).toContain("/agenda?vista=dia&amp;data=2026-12-31&amp;tipo=google#google-" + busy.id);
    expect(html).not.toMatch(/privado|sensível|private\.invalid|Responsável oculto/);
    expect(html.indexOf("Ocupado")).toBeLessThan(html.indexOf("Reunião do CRM"));
    expect(html.match(/>Agendado</g)).toHaveLength(1);
  });

  it("mantém registros locais na falha e nunca inclui itens quando a agenda está indisponível", async () => {
    const failure = await render({ status: "error", entries: [] }, true);
    expect(failure).toContain("Agenda da equipe");
    expect(failure).toContain("Reunião do CRM");
    expect(failure).toContain("Não foi possível atualizar");
    const without = await render(null);
    expect(without).toContain("Reunião do CRM");
    expect(without).not.toContain("Google Agenda");
    expect(without).not.toContain("Abrir agenda");
  });
});
