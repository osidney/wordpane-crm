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
  it("personaliza todas as ocorrências sem interpretar o nome como substituição", () => {
    expect(
      personalize("Olá {{primeiro_nome}} · {{nome}} · {{nome}}", "Ana $&"),
    ).toBe("Olá Ana · Ana $& · Ana $&");
  });
});
