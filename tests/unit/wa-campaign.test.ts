import { describe, it, expect } from "vitest";
import {
  campaign,
  draftCampaign,
  emptySegment,
  personalize,
} from "@/lib/wa-campaign";
describe("campanhas", () => {
  const spec = {
    name: "Ofertas",
    sender: "uaz:principal",
    filters: emptySegment,
    first: { kind: "text", body: "", actions: false, booking: false },
    follow: null,
    hours: 24,
  };
  it("preserva um rascunho incompleto, mas exige mensagem para o envio", () => {
    expect(draftCampaign.safeParse(spec).success).toBe(true);
    expect(campaign.safeParse(spec).success).toBe(false);
  });
  it("aceita rascunhos antigos e exige quantidade e pausa inteiras e positivas quando há cadência", () => {
    expect(draftCampaign.safeParse({...spec,cadence:{batchSize:2,pauseMinutes:1}}).success).toBe(true);
    for(const cadence of [{batchSize:0,pauseMinutes:1},{batchSize:2,pauseMinutes:0},{batchSize:1.5,pauseMinutes:2},{batchSize:1,pauseMinutes:10081}]) {
      expect(draftCampaign.safeParse({...spec,cadence}).success).toBe(false);
    }
  });
  it("personaliza todas as ocorrências sem interpretar o nome como substituição", () => {
    expect(
      personalize("Olá {{primeiro_nome}} · {{nome}} · {{nome}}", "Ana $&"),
    ).toBe("Olá Ana · Ana $& · Ana $&");
  });
});
