import { describe, expect, it } from "vitest";
import { segmentCommand, segmentFilter } from "@/lib/label-segments";
import { segment as campaign } from "@/lib/wa-campaign";
import { followupGuard } from "@/server/followup/service";
const a = "30000000-0000-4000-8000-abcdef000001";
const b = "30000000-0000-4000-8000-abcdef000002";
const filter = { mode: "any", included: [a], excluded: [b], days: 7 };
describe("Segmentos dinâmicos", () => {
  it("permite excluir ou filtrar por tempo mesmo sem inclusão", () => {
    expect(
      segmentFilter.safeParse({ ...filter, included: [], days: 0 }).success,
    ).toBe(true);
    expect(
      segmentFilter.safeParse({ ...filter, included: [], excluded: [] })
        .success,
    ).toBe(true);
  });
  it("evita regras vazias, contraditórias ou inválidas", () => {
    for (const changes of [
      { included: [], excluded: [], days: 0 },
      { excluded: [a.toUpperCase()] },
      { included: [a, a] },
      { days: -1 },
      { days: 0.1 },
      { mode: "none" },
      { included: ["invalid"] },
    ]) {
      expect(segmentFilter.safeParse({ ...filter, ...changes }).success).toBe(
        false,
      );
    }
    expect(
      segmentCommand.safeParse({ op: "save", name: " ", filter }).success,
    ).toBe(false);
  });
  it("preserva segmento e filtro de etiqueta juntos na campanha", () => {
    const filters = {
      segment: a,
      label: b,
      funnel: "",
      stage: "",
      owner: "",
      service: "",
      idle: 0,
    };
    expect(campaign.parse(filters)).toEqual(filters);
  });
  it("interrompe o retorno quando a etiqueta bloqueia ou o contato sai do segmento", () => {
    const live = { moduleAvailable: true, audienceChanged: true } as Parameters<
      typeof followupGuard
    >[0];
    expect(followupGuard(live, null, true)).toContain("público");
  });
});
